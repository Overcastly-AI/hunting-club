/**
 * What our radio told us (MeshClient.ts): its node number, firmware and owner, and the node DB,
 * channels and config from its config dump, kept up to date by what the mesh says live
 * (receiver.ts). Also the positions we chose to forget (forgetPosition).
 */
import { Channel, Config, Mesh } from './protobufs';
import { PUBLIC_KEY_BYTES } from './codec/radio';
import type { CurrentRadioConfig } from './provisioning';
import type { ClientContext } from './meshClientContext';
import type { NodeRecord } from './meshClientTypes';

/** Config sections by name (device, position, lora, ...). */
export type RadioConfigSections = Partial<{
  [K in NonNullable<Config.Config['payloadVariant']['case']>]: Extract<
    Config.Config['payloadVariant'],
    { case: K }
  >['value'];
}>;

type ConfigPart = Extract<Mesh.FromRadio['payloadVariant'], { case: 'config' | 'moduleConfig' }>;

export class NodeDb {
  readonly nodes = new Map<number, NodeRecord>();
  readonly channels = new Map<number, Channel.Channel>();
  readonly config: RadioConfigSections = {};
  readonly moduleConfig: Partial<Record<string, unknown>> = {};

  private readonly context: Pick<ClientContext, 'now' | 'emit'>;
  private ownNodeNum = 0;
  private firmware: string | undefined;
  /** Our radio's owner as its last config dump gave it (our node record may run ahead). */
  private radioUser: Mesh.User | undefined;
  /**
   * When we forgot each node's position (forgetPosition, phone clock in ms), until a live position
   * is heard from it: the radio's node list, handed over again at every connect, never brings an
   * older one back.
   */
  private readonly positionForgottenAt = new Map<number, number>();

  constructor(context: Pick<ClientContext, 'now' | 'emit'>) {
    this.context = context;
  }

  /** Our radio's node number (0 until my_info arrives). */
  get myNodeNum(): number {
    return this.ownNodeNum;
  }

  get firmwareVersion(): string | undefined {
    return this.firmware;
  }

  updateNode(num: number, apply: (n: NodeRecord) => void): NodeRecord {
    const n = this.nodes.get(num) ?? { num };
    apply(n);
    this.nodes.set(num, n);
    this.context.emit('nodeinfo', { node: n });
    return n;
  }

  /** The node a packet came from: our own radio's packets for the phone may say from = 0. */
  originOf(p: Mesh.MeshPacket): number {
    return p.from === 0 ? this.ownNodeNum : p.from;
  }

  /** Our radio's node number, from its my_info. */
  applyMyInfo(myNodeNum: number): void {
    if (this.ownNodeNum && this.ownNodeNum !== myNodeNum) {
      // A different radio: forget the old one's node DB.
      this.nodes.clear();
    }
    this.ownNodeNum = myNodeNum;
  }

  applyMetadata(firmwareVersion: string): void {
    this.firmware = firmwareVersion;
  }

  /** A node from the radio's node list (config dump): what it says of that node. */
  applyNodeInfo(info: Mesh.NodeInfo): void {
    if (info.num === this.ownNodeNum && info.user) this.radioUser = info.user;
    this.updateNode(info.num, (n) => {
      if (info.user) n.user = info.user;
      if (info.position && this.nodeListPositionKept(info.num, info.position)) {
        n.position = info.position;
      }
      if (info.deviceMetrics) {
        n.deviceMetrics = info.deviceMetrics;
        n.deviceMetricsAt =
          info.num === this.ownNodeNum
            ? this.context.now()
            : info.lastHeard
              ? info.lastHeard * 1000
              : undefined;
      }
      if (info.lastHeard) n.lastHeard = info.lastHeard;
      if (info.snr) {
        n.snr = info.snr;
        // The node DB keeps no RSSI: an older packet's would no longer go with this SNR.
        delete n.rssi;
      }
      if (info.hopsAway !== undefined) n.hopsAway = info.hopsAway;
    });
  }

  /** A config or module config section from the dump, kept by its name. */
  applyConfig(v: ConfigPart): void {
    const c = v.value.payloadVariant;
    if (!c.case) return;
    if (v.case === 'config') (this.config as Record<string, unknown>)[c.case] = c.value;
    else this.moduleConfig[c.case] = c.value;
  }

  /**
   * Forgets the last position heard from `node` (the phone keeps only last-known positions): a
   * hunter who now shares zone only (docs/SPEC.md "Zone-only messages", receivers). A position
   * heard later is kept again; the map decides whether to draw it. The radio's node list, handed
   * over again after a reconnect, never brings back one from before (nodeListPositionKept). Our
   * own node is never touched.
   */
  forgetPosition(node: number): void {
    if (node === this.ownNodeNum) return;
    this.positionForgottenAt.set(node, this.context.now());
    const n = this.nodes.get(node);
    if (!n || (!n.position && n.positionAt === undefined)) return;
    this.updateNode(node, (record) => {
      delete record.position;
      delete record.positionAt;
    });
  }

  /** A live position was heard from `node`: kept again (the map decides whether to draw it). */
  positionHeard(node: number): void {
    this.positionForgottenAt.delete(node);
  }

  /** True when our radio knows `node`'s public key, so it can send it a direct message. */
  hasPublicKey(node: number): boolean {
    return this.nodes.get(node >>> 0)?.user?.publicKey.length === PUBLIC_KEY_BYTES;
  }

  /** What our radio holds now, for a read-modify-write (provisioning.ts). */
  get currentRadioConfig(): CurrentRadioConfig {
    const user = this.radioUser;
    return {
      ...(this.config.device ? { device: this.config.device } : {}),
      ...(this.config.position ? { position: this.config.position } : {}),
      ...(this.config.lora ? { lora: this.config.lora } : {}),
      ...(this.channels.size ? { channels: this.channels } : {}),
      ...(user
        ? {
            owner: {
              longName: user.longName,
              shortName: user.shortName,
              isLicensed: user.isLicensed,
            },
          }
        : {}),
    };
  }

  /**
   * Whether a position from the radio's node list may stand for `num`: not when we forgot theirs
   * (forgetPosition) and this one is not dated after that (an undated one could be from before).
   */
  private nodeListPositionKept(num: number, position: Mesh.Position): boolean {
    const forgottenAt = this.positionForgottenAt.get(num);
    return forgottenAt === undefined || position.time * 1000 > forgottenAt;
  }
}
