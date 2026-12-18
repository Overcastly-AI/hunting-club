/**
 * Test doubles for the radio link. No real radio is available to agents, so
 * MeshClient is tested against:
 *
 * - FakeRadio: a scripted Meshtastic radio that implements Transport. It
 *   answers want_config_id with a config dump, answers each phone send with
 *   QueueStatus and a Routing ack/nak, applies local AdminMessages, and can
 *   inject arbitrary FromRadio frames or received packets.
 * - FakeAir: an in-memory "air" shared by several FakeRadios, so two clients
 *   can text each other. It only delivers to radios with a matching channel
 *   (name + key) and can inject duplicate rebroadcasts, the way relays do.
 *
 * FakeRadio follows stock firmware: direct messages as firmware 2.5+ sends them
 * (fakeRadioPhone.ts, fakeRadioAir.ts), settings as AdminModule applies them
 * (fakeRadioAdmin.ts). A radio transmits only with a region, tx_enabled and a PRIMARY
 * channel, and two radios hear each other only on the same region, preset and frequency
 * slot (the primary's name). It composes parts that each own their state
 * (fakeRadioParts.ts): its state, the phone link, the phone's packets, local admin and
 * the air.
 *
 * Everything is delivered asynchronously on the microtask queue (no timers, except a delayed
 * reboot), so tests can drive time with Jest fake timers.
 */
export { FakeAir, type FakeAirOptions } from './fakeAir';
export {
  QUEUE_FULL_RES,
  STOCK_DEFAULT_CHANNEL,
  STOCK_POSITION_CONFIG,
  TEST_PSK,
  fakePublicKey,
  type AckMode,
  type AirPacket,
  type AirReply,
  type AirResult,
  type FakeRadioOptions,
  type InjectedPacketFields,
} from './fakeRadioTypes';
export { FakeRadio } from './fakeRadio';
