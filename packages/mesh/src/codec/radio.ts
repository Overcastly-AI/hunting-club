import { create, fromBinary, toBinary, type MessageInitShape } from '@bufbuild/protobuf';
import { FIRMWARE_MAX_HOP_LIMIT } from '../firmware';
import { Admin, Mesh, Portnums } from '../protobufs';

export const BROADCAST_ADDR = 0xffffffff;
/** Bytes in a Meshtastic public key (Curve25519), as NodeInfo `user.public_key` carries it. */
export const PUBLIC_KEY_BYTES = 32;
/**
 * Meshtastic's default hop limit: only the fallback. The phone sends the radio's configured hop
 * limit (usableHopLimit), and this only when the radio has none it can use.
 */
export const DEFAULT_HOP_LIMIT = 3;
/** `hop` when firmware takes it (1 to FIRMWARE_MAX_HOP_LIMIT), else DEFAULT_HOP_LIMIT. */
export const usableHopLimit = (hop: number | undefined): number =>
  hop !== undefined && hop >= 1 && hop <= FIRMWARE_MAX_HOP_LIMIT ? hop : DEFAULT_HOP_LIMIT;
/** Firmware DATA_PAYLOAD_LEN is 233; leave room for request_id/reply_id. */
export const MAX_DATA_PAYLOAD_BYTES = 228;
/**
 * What firmware 2.5+ adds to a direct message it encrypts to the other radio's public key (its
 * MESHTASTIC_PKC_OVERHEAD: an 8-byte auth tag and a 4-byte nonce), out of the same packet.
 */
export const PKI_OVERHEAD_BYTES = 12;
/** The most a direct message to another node may carry, after its encryption overhead. */
export const MAX_DIRECT_PAYLOAD_BYTES = MAX_DATA_PAYLOAD_BYTES - PKI_OVERHEAD_BYTES;
/** want_config_id nonces with special meaning in firmware; never use them for a full dump. */
/** Firmware TX queue length (QueueStatus.maxlen on current radios). */
export const RADIO_TX_QUEUE_SIZE = 16;
export const SPECIAL_CONFIG_NONCES: readonly number[] = [69420, 69421];

export { nodeId } from './nodeId';

export type ToRadio = Mesh.ToRadio;
export type FromRadio = Mesh.FromRadio;
export type MeshPacket = Mesh.MeshPacket;

export function encodeToRadio(msg: MessageInitShape<typeof Mesh.ToRadioSchema>): Uint8Array {
  return toBinary(Mesh.ToRadioSchema, create(Mesh.ToRadioSchema, msg));
}

export function decodeToRadio(bytes: Uint8Array): ToRadio {
  return fromBinary(Mesh.ToRadioSchema, bytes);
}

export function encodeFromRadio(msg: MessageInitShape<typeof Mesh.FromRadioSchema>): Uint8Array {
  return toBinary(Mesh.FromRadioSchema, create(Mesh.FromRadioSchema, msg));
}

/**
 * Decodes one FromRadio. Unknown fields and variants added by newer
 * firmware decode to `payloadVariant.case === undefined` (or a case this
 * build ignores) instead of throwing. Returns undefined only for bytes that
 * are not a valid protobuf at all.
 */
export function decodeFromRadio(bytes: Uint8Array): FromRadio | undefined {
  try {
    return fromBinary(Mesh.FromRadioSchema, bytes, { readUnknownFields: false });
  } catch {
    return undefined;
  }
}

export const wantConfig = (nonce: number): Uint8Array =>
  encodeToRadio({ payloadVariant: { case: 'wantConfigId', value: nonce } });

export const heartbeat = (nonce = 0): Uint8Array =>
  encodeToRadio({ payloadVariant: { case: 'heartbeat', value: { nonce } } });

export const disconnectMessage = (): Uint8Array =>
  encodeToRadio({ payloadVariant: { case: 'disconnect', value: true } });

export interface DataPacketInit {
  id: number;
  portnum: Portnums.PortNum | number;
  payload: Uint8Array;
  to?: number;
  channel?: number;
  wantAck?: boolean;
  wantResponse?: boolean;
  hopLimit?: number;
  replyId?: number;
}

/**
 * True when a packet to `to` goes to another node, one to one: firmware may encrypt it to that
 * node's public key. Not a broadcast, and not our own radio (`ownNode`; 0 is the local radio too).
 */
export const isRemoteDirect = (to: number, ownNode: number): boolean =>
  to !== BROADCAST_ADDR && to !== 0 && to !== ownNode;

/**
 * A phone-originated MeshPacket. `from` is left 0; the radio fills in its own node number.
 * `ownNode` (our radio's node number) tells a direct message to another node, which must leave
 * room for its encryption.
 */
export function buildDataPacket(
  init: DataPacketInit,
  ownNode = 0,
): MessageInitShape<typeof Mesh.MeshPacketSchema> {
  const to = (init.to ?? BROADCAST_ADDR) >>> 0;
  const max = isRemoteDirect(to, ownNode) ? MAX_DIRECT_PAYLOAD_BYTES : MAX_DATA_PAYLOAD_BYTES;
  if (init.payload.length > max) {
    throw new RangeError(`Payload is ${init.payload.length} bytes; max ${max}`);
  }
  return {
    id: init.id >>> 0,
    to,
    channel: init.channel ?? 0,
    wantAck: init.wantAck ?? false,
    hopLimit: init.hopLimit ?? DEFAULT_HOP_LIMIT,
    payloadVariant: {
      case: 'decoded',
      value: {
        portnum: init.portnum,
        payload: init.payload,
        wantResponse: init.wantResponse ?? false,
        replyId: init.replyId ?? 0,
      },
    },
  };
}

export function encodePacket(init: DataPacketInit): Uint8Array {
  return encodeToRadio({ payloadVariant: { case: 'packet', value: buildDataPacket(init) } });
}

export function encodeAdmin(msg: MessageInitShape<typeof Admin.AdminMessageSchema>): Uint8Array {
  return toBinary(Admin.AdminMessageSchema, create(Admin.AdminMessageSchema, msg));
}

export function decodeAdmin(bytes: Uint8Array): Admin.AdminMessage {
  return fromBinary(Admin.AdminMessageSchema, bytes);
}

export function encodeRouting(errorReason: Mesh.Routing_Error): Uint8Array {
  return toBinary(
    Mesh.RoutingSchema,
    create(Mesh.RoutingSchema, { variant: { case: 'errorReason', value: errorReason } }),
  );
}

export { encodeUtf8, decodeUtf8 } from '../runtime';
