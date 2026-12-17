/**
 * MeshClient's collaborators, made and wired to each other (MeshClient.ts). Each owns its state
 * and reaches the others only through the small interface its constructor takes.
 */
import type { RandomSource } from './random';
import type { Transport } from './transport';
import { sendTiming, type ClientContext } from './meshClientContext';
import type { MeshClientOptions, SendHandle } from './meshClientTypes';
import type { SendPacketInit } from './outgoing';
import { NodeDb } from './nodeDb';
import { Link } from './link';
import { SettingsTransaction } from './settingsTransaction';
import { SendQueue } from './sendQueue';
import { Receiver } from './receiver';
import { TracerouteTracker } from './tracerouteTracker';
import { RadioSettings } from './radioSettings';

export interface ClientParts {
  readonly db: NodeDb;
  readonly link: Link;
  readonly settingsTxn: SettingsTransaction;
  readonly queue: SendQueue;
  readonly traceroutes: TracerouteTracker;
  readonly receiver: Receiver;
  readonly settings: RadioSettings;
}

/** What the client itself gives its parts. */
export interface ClientShell {
  readonly context: ClientContext;
  readonly transport: Transport;
  readonly random: RandomSource;
  /** MeshClient.sendPacket. */
  readonly send: (init: SendPacketInit) => SendHandle;
}

export function composeClient(opts: MeshClientOptions, shell: ClientShell): ClientParts {
  const { context, transport, send } = shell;
  const db = new NodeDb(context);
  const isReady = () => link.state === 'ready';
  const settingsTxn = new SettingsTransaction({
    ...context,
    isReady,
    resume: () => queue.pump(),
  });
  const queue = new SendQueue({
    ...context,
    transport,
    timing: sendTiming(opts),
    canWrite: () => isReady() && link.isUp,
    isLinkUp: () => link.isUp,
    myNodeNum: () => db.myNodeNum,
    settings: settingsTxn,
  });
  const traceroutes = new TracerouteTracker({ ...context, send });
  const receiver = new Receiver({
    ...context,
    dedupTtlMs: opts.dedupTtlMs ?? 30 * 60_000,
    db,
    replies: queue,
    traceroutes,
  });
  const link: Link = composeLink(opts, shell, { db, settingsTxn, queue, receiver });
  const settings = new RadioSettings({ send, settled: () => settingsTxn.settled(), db });
  return { db, link, settingsTxn, queue, traceroutes, receiver, settings };
}

function composeLink(
  opts: MeshClientOptions,
  { context, transport, random }: ClientShell,
  {
    db,
    settingsTxn,
    queue,
    receiver,
  }: Pick<ClientParts, 'db' | 'settingsTxn' | 'queue' | 'receiver'>,
): Link {
  return new Link({
    ...context,
    transport,
    random,
    handshakeTimeoutMs: opts.handshakeTimeoutMs ?? 30_000,
    db,
    traffic: {
      up: () => queue.linkUp(),
      lost: () => {
        queue.linkLost();
        settingsTxn.linkLost();
      },
      ready: () => {
        settingsTxn.configDumped();
        queue.pump();
      },
      queueStatus: (qs) => queue.handleQueueStatus(qs),
      packet: (p) => receiver.handlePacket(p),
    },
  });
}
