/**
 * A packet MeshClient sends (MeshClient.ts): built and encoded once when it is queued, with the
 * promises its SendHandle settles. The send queue (sendQueue.ts) writes it and waits on the radio.
 */
import {
  BROADCAST_ADDR,
  buildDataPacket,
  encodeToRadio,
  usableHopLimit,
  type DataPacketInit,
} from './codec/radio';
import { randomUint32, type RandomSource } from './random';
import type { TimerHandle } from './runtime';
import type { DeliveryResult, SendHandle } from './meshClientTypes';

/** A packet in the send queue, or written and waiting for the radio's answer. */
export interface Outgoing {
  id: number;
  /** Destination node (BROADCAST_ADDR for a broadcast). */
  to: number;
  bytes: Uint8Array;
  /** Wait for a Routing reply (ack/nak) before settling. */
  wantAck: boolean;
  portnum: number;
  resolve: (r: DeliveryResult) => void;
  /** Settles SendHandle.written (only its first call counts). */
  markWritten: (written: boolean) => void;
  timer?: TimerHandle;
  /** One begin...commit settings transaction to our radio: its packets go together or not at all. */
  txn?: number;
  /** begin_edit_settings or commit_edit_settings of `txn`. */
  edit?: 'begin' | 'commit';
}

/** What MeshClient.sendPacket takes. A random packet id is chosen unless one is given. */
export type SendPacketInit = Omit<DataPacketInit, 'id'> & {
  id?: number;
  /** Settle on a Routing reply even without want_ack (local admin requests answer with one). */
  awaitRouting?: boolean;
  /** Part of a settings transaction (sendAdminMessages). */
  edit?: { txn: number; edit?: 'begin' | 'commit' };
};

/** Our radio as a new packet needs it: ids, our node number and the hop limit set on it. */
export interface PacketSource {
  readonly random: RandomSource;
  readonly myNodeNum: number;
  /** The hop limit in our radio's LoRa config, if its config dump gave one. */
  readonly hopLimit: number | undefined;
}

/** `init` built into a packet for the send queue, and the handle that reports on it. */
export function newOutgoing(
  init: SendPacketInit,
  radio: PacketSource,
): { item: Outgoing; handle: SendHandle } {
  const { awaitRouting, edit, ...packetInit } = init;
  const id = init.id ?? randomUint32(radio.random);
  const to = (init.to ?? BROADCAST_ADDR) >>> 0;
  // As the stock apps do: the hop limit set on our radio (the group's, from the hunt radio profile).
  const hopLimit = init.hopLimit ?? usableHopLimit(radio.hopLimit);
  const packet = buildDataPacket({ ...packetInit, id, to, hopLimit }, radio.myNodeNum);
  const bytes = encodeToRadio({ payloadVariant: { case: 'packet', value: packet } });
  let resolve!: (r: DeliveryResult) => void;
  const result = new Promise<DeliveryResult>((r) => (resolve = r));
  let markWritten!: (w: boolean) => void;
  const written = new Promise<boolean>((r) => (markWritten = r));
  const item: Outgoing = {
    id,
    to,
    bytes,
    wantAck: (init.wantAck ?? false) || (awaitRouting ?? false),
    portnum: Number(init.portnum),
    resolve,
    markWritten,
    ...(edit ? { txn: edit.txn, ...(edit.edit ? { edit: edit.edit } : {}) } : {}),
  };
  return { item, handle: { id, result, written } };
}
