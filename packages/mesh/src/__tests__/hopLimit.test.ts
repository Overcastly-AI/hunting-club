/**
 * Packets go out with the hop limit set on our radio (the group's 1 to 7, written by the hunt radio
 * profile), as the stock apps send them; the Meshtastic default 3 only while it is unknown or out
 * of firmware's range.
 */
import { create } from '@bufbuild/protobuf';
import { Config } from '../protobufs';
import { defaultLoRaConfig } from '../codec/channelUrl';
import { DEFAULT_HOP_LIMIT } from '../codec/radio';
import { FIRMWARE_MAX_HOP_LIMIT } from '../firmware';
import { connectedClient, tick } from '../testing/fixtures';
import type { FakeRadio } from '../transports/FakeTransport';

const loraWithHops = (hopLimit: number): Config.Config_LoRaConfig =>
  create(Config.Config_LoRaConfigSchema, { ...defaultLoRaConfig(), hopLimit });

const sentHopLimits = (radio: FakeRadio): number[] => radio.sentPackets().map((p) => p.hopLimit);

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('hop limit on sent packets', () => {
  it.each([1, 5, FIRMWARE_MAX_HOP_LIMIT])("uses the radio's hop limit %i", async (hops) => {
    const { radio, client } = await connectedClient({ lora: loraWithHops(hops) });
    client.sendText('x', { wantAck: false });
    await tick(1000);
    expect(sentHopLimits(radio)).toEqual([hops]);
  });

  it.each([0, FIRMWARE_MAX_HOP_LIMIT + 1])(
    'falls back to the default for a radio hop limit of %i',
    async (hops) => {
      const { radio, client } = await connectedClient({ lora: loraWithHops(hops) });
      client.sendText('x', { wantAck: false });
      await tick(1000);
      expect(sentHopLimits(radio)).toEqual([DEFAULT_HOP_LIMIT]);
    },
  );

  it('keeps a hop limit the caller asks for', async () => {
    const { radio, client } = await connectedClient({ lora: loraWithHops(6) });
    client.sendText('x', { wantAck: false, hopLimit: 2 });
    await tick(1000);
    expect(sentHopLimits(radio)).toEqual([2]);
  });
});
