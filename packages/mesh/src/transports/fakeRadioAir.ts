/**
 * FakeRadio on the air (FakeTransport.ts): packets heard from other radios (FakeAir), the answers
 * firmware sends by itself (NodeInfo and position requests), and what the radio sends on its own.
 *
 * A direct message's destination (firmware 2.5+, src/mesh/Router.cpp) answers on its primary
 * channel: an ack, PKI_UNKNOWN_PUBKEY when it has no key for the sender (the sender's radio then
 * sends it its NodeInfo), or NO_CHANNEL when it cannot read it (an old key, or a direct text that
 * was not public-key encrypted). Keys are pinned: a NodeInfo never replaces a key a radio already
 * holds. The radio broadcasts its own position (GPS, or the phone's last one) on the first channel
 * with a non-zero position_precision, and none when every channel has 0.
 */
import { bytesEqual, encodeUtf8 } from '../runtime';
import { create, fromBinary, toBinary } from '@bufbuild/protobuf';
import { Channel, Mesh, Portnums } from '../protobufs';
import { PORT } from '../codec/ports';
import { BROADCAST_ADDR, DEFAULT_HOP_LIMIT, encodeFromRadio } from '../codec/radio';
import type { FakeAir } from './fakeAir';
import {
  hasKey,
  type AirReply,
  type RxResult,
  type AirResult,
  type AirPacket,
  type RadioControls,
} from './fakeRadioTypes';
import type { RadioState } from './fakeRadioState';
import type { PhoneLink } from './fakeRadioLink';

export interface RadioOnAirDeps {
  readonly state: RadioState;
  readonly controls: Pick<RadioControls, 'gps' | 'validTime'>;
  /** Hands the phone what the radio heard (fakeRadioLink.ts). */
  readonly link: Pick<PhoneLink, 'deliverPacket' | 'injectData'>;
  /** Transmits on `air` as this radio. */
  readonly transmit: (air: FakeAir, p: AirPacket) => AirResult;
}

export class RadioOnAir {
  private readonly deps: RadioOnAirDeps;
  private readonly answeredRequests = new Set<string>();

  constructor(deps: RadioOnAirDeps) {
    this.deps = deps;
  }

  /** Called by FakeAir when a packet reaches this radio: whether it could decrypt it, and its reply. */
  receive(p: AirPacket, hopLimit: number): RxResult {
    const state = this.deps.state;
    const forUs = p.to === state.nodeNum;
    // Our answer to a want_ack packet for us; firmware sends errors on the primary channel.
    const answer = (error: Mesh.Routing_Error, channel = this.primaryChannel()): RxResult => ({
      heard: error === Mesh.Routing_Error.NONE,
      ...(forUs && p.wantAck && channel ? { reply: { error, channel } } : {}),
    });
    if (p.pki) {
      if (!forUs) return { heard: false }; // Only the destination can read it.
      if (!state.pki) return answer(Mesh.Routing_Error.NO_CHANNEL);
      const senderKey = state.knownNodes.get(p.from)?.publicKey;
      if (!hasKey(senderKey)) return answer(Mesh.Routing_Error.PKI_UNKNOWN_PUBKEY);
      if (
        !bytesEqual(senderKey, p.pki.senderKey) ||
        !bytesEqual(p.pki.recipientKey, state.user.publicKey)
      ) {
        return answer(Mesh.Routing_Error.NO_CHANNEL); // An old key: it decrypts to nothing.
      }
      // Decrypted with the sender's key: channel 0, whatever channel either radio is on.
      this.deliverFromAir(p, hopLimit, 0, { pkiEncrypted: true, publicKey: senderKey });
      return answer(Mesh.Routing_Error.NONE);
    }
    const idx = state.channelIndexFor(p.channel.name, p.channel.psk);
    if (idx < 0) return answer(Mesh.Routing_Error.NO_CHANNEL);
    if (p.to !== BROADCAST_ADDR && !forUs) return { heard: true }; // Heard, not for us.
    if (forUs && state.pki && Number(p.data.portnum) === PORT.text) {
      // Firmware 2.5+: "Rejecting legacy DM" (a direct text not encrypted to our key).
      return answer(Mesh.Routing_Error.NO_CHANNEL);
    }
    this.learnNodeInfo(p);
    this.deliverFromAir(p, hopLimit, idx);
    this.answerNodeInfoRequest(p, idx);
    this.answerPositionRequest(p, idx);
    const ch = state.channels[idx]!.settings!;
    return answer(Mesh.Routing_Error.NONE, { name: ch.name, psk: ch.psk });
  }

  private primaryChannel(): AirReply['channel'] | undefined {
    const s = this.deps.state.channels[0]?.settings;
    return s && { name: s.name, psk: s.psk };
  }

  private deliverFromAir(
    p: AirPacket,
    hopLimit: number,
    channel: number,
    pki: { pkiEncrypted: true; publicKey: Uint8Array } | Record<string, never> = {},
  ): void {
    this.deps.link.deliverPacket(
      encodeFromRadio({
        payloadVariant: {
          case: 'packet',
          value: {
            from: p.from,
            to: p.to,
            id: p.id,
            channel,
            hopStart: p.hopStart,
            hopLimit,
            wantAck: p.wantAck,
            rxTime: this.deps.controls.validTime ? 1_764_100_000 : 0,
            rxSnr: 6.5,
            ...pki,
            payloadVariant: { case: 'decoded', value: p.data },
          },
        },
      }),
    );
  }

  /** Like firmware's NodeDB::updateUser: keep the node's info, but never replace a known key. */
  private learnNodeInfo(p: AirPacket): void {
    const { nodeNum, knownNodes } = this.deps.state;
    if (p.data.portnum !== Portnums.PortNum.NODEINFO_APP || p.from === nodeNum) return;
    let user: Mesh.User;
    try {
      user = fromBinary(Mesh.UserSchema, p.data.payload);
    } catch {
      return;
    }
    const known = knownNodes.get(p.from)?.publicKey;
    if (hasKey(known)) user.publicKey = known;
    knownNodes.set(p.from, user);
  }

  /** Our node info straight to one node (firmware's NodeInfoModule::sendOurNodeInfo). */
  sendOurNodeInfo(to: number, channel: AirReply['channel'], requestId = 0): void {
    const state = this.deps.state;
    if (!state.air) return;
    this.deps.transmit(state.air, {
      from: state.nodeNum,
      to,
      id: state.nextId(),
      hopStart: DEFAULT_HOP_LIMIT,
      wantAck: false,
      channel,
      data: create(Mesh.DataSchema, {
        portnum: Portnums.PortNum.NODEINFO_APP,
        payload: toBinary(Mesh.UserSchema, state.user),
        requestId,
      }),
    });
  }

  /** Like firmware's NodeInfo module: a node-info request with want_response gets our node info back. */
  private answerNodeInfoRequest(p: AirPacket, channelIndex: number): void {
    const state = this.deps.state;
    if (p.data.portnum !== Portnums.PortNum.NODEINFO_APP || !p.data.wantResponse || !state.air)
      return;
    const key = `${p.from}:${p.id}`;
    if (this.answeredRequests.has(key)) return; // relay copies of the same request
    this.answeredRequests.add(key);
    const ch = state.channels[channelIndex]!.settings!;
    this.sendOurNodeInfo(p.from, { name: ch.name, psk: ch.psk }, p.id);
  }

  /**
   * Like firmware's PositionModule::allocReply: a position request with want_response gets our
   * position back on the channel it came on, but only when that channel's position_precision is
   * non-zero ("Skip location send because precision is set to 0!"): a radio sharing zone only
   * never answers with its position.
   */
  private answerPositionRequest(p: AirPacket, channelIndex: number): void {
    if (Number(p.data.portnum) !== PORT.position || !p.data.wantResponse) return;
    const key = `${p.from}:${p.id}:position`;
    if (this.answeredRequests.has(key)) return; // relay copies of the same request
    this.answeredRequests.add(key);
    const channel = this.deps.state.channels[channelIndex];
    const precision = channel?.settings?.moduleSettings?.positionPrecision ?? 0;
    const at = this.ownPosition();
    if (precision === 0 || !at) return;
    const payload = toBinary(
      Mesh.PositionSchema,
      create(Mesh.PositionSchema, { ...at, precisionBits: precision }),
    );
    this.transmitOwn(channelIndex, Portnums.PortNum.POSITION_APP, payload, p.from, p.id);
  }

  /** Our position as firmware shares it: GPS, else the phone's last. */
  private ownPosition(): Mesh.Position | undefined {
    const { gps } = this.deps.controls;
    return gps
      ? create(Mesh.PositionSchema, {
          latitudeI: Math.round(gps.lat * 1e7),
          longitudeI: Math.round(gps.lon * 1e7),
          locationSource: Mesh.Position_LocSource.LOC_INTERNAL,
        })
      : this.deps.state.localPosition;
  }

  // ---- The radio's own UI and modules ----

  /** A text typed on the radio itself (its screen or canned messages), broadcast on `channel`. */
  sendFromDevice(text: string, channel = 0): AirResult {
    return this.transmitOwn(channel, Portnums.PortNum.TEXT_MESSAGE_APP, encodeUtf8(text));
  }

  /**
   * Firmware's PositionModule tick: our position (GPS, else the phone's last) goes out on the
   * first channel with a non-zero position_precision. Returns whether it sent one.
   */
  broadcastOwnPosition(): boolean {
    const state = this.deps.state;
    const at = this.ownPosition();
    if (!at) return false;
    const index = state.channels.findIndex(
      (c) =>
        c?.settings &&
        c.role !== Channel.Channel_Role.DISABLED &&
        (c.settings.moduleSettings?.positionPrecision ?? 0) !== 0,
    );
    if (index < 0) return false; // "Skip location send because precision is set to 0!"
    const p = create(Mesh.PositionSchema, {
      ...at,
      time: this.deps.controls.validTime ? Math.floor(Date.now() / 1000) : 0,
      precisionBits: state.channels[index]!.settings!.moduleSettings!.positionPrecision,
    });
    const payload = toBinary(Mesh.PositionSchema, p);
    const sent = this.transmitOwn(index, Portnums.PortNum.POSITION_APP, payload).sent;
    // sendToMesh(p, RX_SRC_LOCAL, ccToPhone = true): the phone sees its radio's own position.
    if (sent) {
      this.deps.link.injectData(state.nodeNum, Portnums.PortNum.POSITION_APP, payload, {
        channel: index,
      });
    }
    return sent;
  }

  private transmitOwn(
    channel: number,
    portnum: Portnums.PortNum,
    payload: Uint8Array,
    to: number = BROADCAST_ADDR,
    requestId = 0,
  ): AirResult & { sent: boolean } {
    const state = this.deps.state;
    const ch = state.channels[channel];
    if (
      !state.air ||
      !state.canTransmit ||
      !ch?.settings ||
      ch.role === Channel.Channel_Role.DISABLED
    ) {
      return { heard: [], replies: new Map(), sent: false };
    }
    const r = this.deps.transmit(state.air, {
      from: state.nodeNum,
      to,
      id: state.nextId(),
      hopStart: state.lora.hopLimit || DEFAULT_HOP_LIMIT,
      wantAck: false,
      channel: { name: ch.settings.name, psk: ch.settings.psk },
      data: create(Mesh.DataSchema, { portnum, payload, requestId }),
    });
    return { ...r, sent: true };
  }
}
