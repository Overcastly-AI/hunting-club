/**
 * FakeRadio on the air (FakeTransport.ts): packets heard from other radios (FakeAir), the answers
 * firmware sends by itself (NodeInfo and position requests), and what the radio sends on its own.
 */
import { bytesEqual, encodeUtf8 } from '../runtime';
import { create, fromBinary, toBinary } from '@bufbuild/protobuf';
import { Channel, Mesh, Portnums } from '../protobufs';
import { PORT } from '../codec/ports';
import { BROADCAST_ADDR, DEFAULT_HOP_LIMIT, encodeFromRadio } from '../codec/radio';
import {
  hasKey,
  type AirReply,
  type RxResult,
  type AirResult,
  type AirPacket,
} from './fakeRadioTypes';
import { FakeRadioPhone } from './fakeRadioPhone';

export abstract class FakeRadioAir extends FakeRadioPhone {
  /** Called by FakeAir when a packet reaches this radio: whether it could decrypt it, and its reply. */
  receiveFromAir(p: AirPacket, hopLimit: number): RxResult {
    const forUs = p.to === this.nodeNum;
    // Our answer to a want_ack packet for us; firmware sends errors on the primary channel.
    const answer = (error: Mesh.Routing_Error, channel = this.primaryChannel()): RxResult => ({
      heard: error === Mesh.Routing_Error.NONE,
      ...(forUs && p.wantAck && channel ? { reply: { error, channel } } : {}),
    });
    if (p.pki) {
      if (!forUs) return { heard: false }; // Only the destination can read it.
      if (!this.pki) return answer(Mesh.Routing_Error.NO_CHANNEL);
      const senderKey = this.knownNodes.get(p.from)?.publicKey;
      if (!hasKey(senderKey)) return answer(Mesh.Routing_Error.PKI_UNKNOWN_PUBKEY);
      if (
        !bytesEqual(senderKey, p.pki.senderKey) ||
        !bytesEqual(p.pki.recipientKey, this.user.publicKey)
      ) {
        return answer(Mesh.Routing_Error.NO_CHANNEL); // An old key: it decrypts to nothing.
      }
      // Decrypted with the sender's key: channel 0, whatever channel either radio is on.
      this.deliverFromAir(p, hopLimit, 0, { pkiEncrypted: true, publicKey: senderKey });
      return answer(Mesh.Routing_Error.NONE);
    }
    const idx = this.channelIndexFor(p.channel.name, p.channel.psk);
    if (idx < 0) return answer(Mesh.Routing_Error.NO_CHANNEL);
    if (p.to !== BROADCAST_ADDR && !forUs) return { heard: true }; // Heard, not for us.
    if (forUs && this.pki && Number(p.data.portnum) === PORT.text) {
      // Firmware 2.5+: "Rejecting legacy DM" (a direct text not encrypted to our key).
      return answer(Mesh.Routing_Error.NO_CHANNEL);
    }
    this.learnNodeInfo(p);
    this.deliverFromAir(p, hopLimit, idx);
    this.answerNodeInfoRequest(p, idx);
    this.answerPositionRequest(p, idx);
    const ch = this.channels[idx]!.settings!;
    return answer(Mesh.Routing_Error.NONE, { name: ch.name, psk: ch.psk });
  }

  protected primaryChannel(): AirReply['channel'] | undefined {
    const s = this.channels[0]?.settings;
    return s && { name: s.name, psk: s.psk };
  }

  protected deliverFromAir(
    p: AirPacket,
    hopLimit: number,
    channel: number,
    pki: { pkiEncrypted: true; publicKey: Uint8Array } | Record<string, never> = {},
  ): void {
    this.deliverPacket(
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
            rxTime: this.validTime ? 1_764_100_000 : 0,
            rxSnr: 6.5,
            ...pki,
            payloadVariant: { case: 'decoded', value: p.data },
          },
        },
      }),
    );
  }

  /** Like firmware's NodeDB::updateUser: keep the node's info, but never replace a known key. */
  protected learnNodeInfo(p: AirPacket): void {
    if (p.data.portnum !== Portnums.PortNum.NODEINFO_APP || p.from === this.nodeNum) return;
    let user: Mesh.User;
    try {
      user = fromBinary(Mesh.UserSchema, p.data.payload);
    } catch {
      return;
    }
    const known = this.knownNodes.get(p.from)?.publicKey;
    if (hasKey(known)) user.publicKey = known;
    this.knownNodes.set(p.from, user);
  }

  /** Our node info straight to one node (firmware's NodeInfoModule::sendOurNodeInfo). */
  protected sendOurNodeInfo(to: number, channel: AirReply['channel'], requestId = 0): void {
    this.air?.transmit(this, {
      from: this.nodeNum,
      to,
      id: this.nextPacketId++,
      hopStart: DEFAULT_HOP_LIMIT,
      wantAck: false,
      channel,
      data: create(Mesh.DataSchema, {
        portnum: Portnums.PortNum.NODEINFO_APP,
        payload: toBinary(Mesh.UserSchema, this.user),
        requestId,
      }),
    });
  }

  /** Like firmware's NodeInfo module: a node-info request with want_response gets our node info back. */
  protected answerNodeInfoRequest(p: AirPacket, channelIndex: number): void {
    if (p.data.portnum !== Portnums.PortNum.NODEINFO_APP || !p.data.wantResponse || !this.air)
      return;
    const key = `${p.from}:${p.id}`;
    if (this.answeredRequests.has(key)) return; // relay copies of the same request
    this.answeredRequests.add(key);
    const ch = this.channels[channelIndex]!.settings!;
    this.sendOurNodeInfo(p.from, { name: ch.name, psk: ch.psk }, p.id);
  }

  /**
   * Like firmware's PositionModule::allocReply: a position request with want_response gets our
   * position back on the channel it came on, but only when that channel's position_precision is
   * non-zero ("Skip location send because precision is set to 0!"): a radio sharing zone only
   * never answers with its position.
   */
  protected answerPositionRequest(p: AirPacket, channelIndex: number): void {
    if (Number(p.data.portnum) !== PORT.position || !p.data.wantResponse) return;
    const key = `${p.from}:${p.id}:position`;
    if (this.answeredRequests.has(key)) return; // relay copies of the same request
    this.answeredRequests.add(key);
    const precision = this.channels[channelIndex]?.settings?.moduleSettings?.positionPrecision ?? 0;
    const at = this.ownPosition();
    if (precision === 0 || !at) return;
    const payload = toBinary(
      Mesh.PositionSchema,
      create(Mesh.PositionSchema, { ...at, precisionBits: precision }),
    );
    this.transmitOwn(channelIndex, Portnums.PortNum.POSITION_APP, payload, p.from, p.id);
  }

  /** Our position as firmware shares it: GPS, else the phone's last. */
  protected ownPosition(): Mesh.Position | undefined {
    return this.gps
      ? create(Mesh.PositionSchema, {
          latitudeI: Math.round(this.gps.lat * 1e7),
          longitudeI: Math.round(this.gps.lon * 1e7),
          locationSource: Mesh.Position_LocSource.LOC_INTERNAL,
        })
      : this.localPosition;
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
    const at = this.ownPosition();
    if (!at) return false;
    const index = this.channels.findIndex(
      (c) =>
        c?.settings &&
        c.role !== Channel.Channel_Role.DISABLED &&
        (c.settings.moduleSettings?.positionPrecision ?? 0) !== 0,
    );
    if (index < 0) return false; // "Skip location send because precision is set to 0!"
    const p = create(Mesh.PositionSchema, {
      ...at,
      time: this.validTime ? Math.floor(Date.now() / 1000) : 0,
      precisionBits: this.channels[index]!.settings!.moduleSettings!.positionPrecision,
    });
    const payload = toBinary(Mesh.PositionSchema, p);
    const sent = this.transmitOwn(index, Portnums.PortNum.POSITION_APP, payload).sent;
    // sendToMesh(p, RX_SRC_LOCAL, ccToPhone = true): the phone sees its radio's own position.
    if (sent)
      this.injectData(this.nodeNum, Portnums.PortNum.POSITION_APP, payload, { channel: index });
    return sent;
  }

  private transmitOwn(
    channel: number,
    portnum: Portnums.PortNum,
    payload: Uint8Array,
    to: number = BROADCAST_ADDR,
    requestId = 0,
  ): AirResult & { sent: boolean } {
    const ch = this.channels[channel];
    if (
      !this.air ||
      !this.canTransmit ||
      !ch?.settings ||
      ch.role === Channel.Channel_Role.DISABLED
    ) {
      return { heard: [], replies: new Map(), sent: false };
    }
    const r = this.air.transmit(this, {
      from: this.nodeNum,
      to,
      id: this.nextPacketId++,
      hopStart: this.lora.hopLimit || DEFAULT_HOP_LIMIT,
      wantAck: false,
      channel: { name: ch.settings.name, psk: ch.settings.psk },
      data: create(Mesh.DataSchema, { portnum, payload, requestId }),
    });
    return { ...r, sent: true };
  }
}
