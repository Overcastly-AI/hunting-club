/**
 * The packets MeshClient's own sends are made of (MeshClient.ts), as the stock apps make them.
 * Pure: each builds what MeshClient.sendPacket takes.
 */
import { create, toBinary } from '@bufbuild/protobuf';
import { Mesh, Portnums } from './protobufs';
import { HUNTCLUB_PORT, encodeAppMessage, type AppMessage } from './codec/appPort';
import { encodeUtf8 } from './runtime';
import type { PhonePosition, SendOptions } from './meshClientTypes';
import type { SendPacketInit } from './outgoing';

/** A text message; it asks for an ack unless told not to. */
export const textPacket = (text: string, opts: SendOptions): SendPacketInit => ({
  ...opts,
  portnum: Portnums.PortNum.TEXT_MESSAGE_APP,
  payload: encodeUtf8(text),
  wantAck: opts.wantAck ?? true,
});

/** An app-port message. Spec: app messages request an ack. */
export function appMessagePacket(message: AppMessage, opts: SendOptions): SendPacketInit {
  const payload = encodeAppMessage(message);
  return { ...opts, portnum: HUNTCLUB_PORT, payload, wantAck: opts.wantAck ?? true };
}

/** The phone's GPS fix as a POSITION_APP broadcast on `channel` (default 0). */
export function positionPacket(position: PhonePosition, channel = 0): SendPacketInit {
  const p = create(Mesh.PositionSchema, {
    latitudeI: Math.round(position.lat * 1e7),
    longitudeI: Math.round(position.lon * 1e7),
    time: Math.floor(position.time / 1000),
    locationSource: Mesh.Position_LocSource.LOC_EXTERNAL,
    ...(position.altitude !== undefined ? { altitude: Math.round(position.altitude) } : {}),
  });
  return {
    portnum: Portnums.PortNum.POSITION_APP,
    payload: toBinary(Mesh.PositionSchema, p),
    channel,
    wantAck: false,
  };
}

/** Our node info, broadcast on a channel (default 0) or sent to one node. */
export const nodeInfoPacket = (
  user: Mesh.User,
  opts: { channel?: number; wantResponse?: boolean; to?: number },
): SendPacketInit => ({
  portnum: Portnums.PortNum.NODEINFO_APP,
  payload: toBinary(Mesh.UserSchema, user),
  channel: opts.channel ?? 0,
  wantResponse: opts.wantResponse ?? false,
  ...(opts.to !== undefined ? { to: opts.to } : {}),
});
