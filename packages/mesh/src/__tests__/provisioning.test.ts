import { create } from '@bufbuild/protobuf';
import { AppOnly, Channel, Config } from '../protobufs';
import {
  HUNT_NODE_INFO_BROADCAST_SECS,
  RECOMMENDED_POSITION_CONFIG,
  RadioProfileError,
  buildProvisioningMessages,
  planFromChannelSet,
  provisioningWrite,
  type AdminMessage,
  type CurrentRadioConfig,
} from '../provisioning';
import {
  HUNT_POSITION_PRECISION,
  MAX_CHANNELS,
  clubChannelSet,
  generatePartyChannelSet,
} from '../codec/channelUrl';
import { decodeJoinUrl, encodeJoinUrl } from '../codec/joinUrl';
import { base64UrlEncode } from '@huntclub/shared';
import { FakeRadio, STOCK_POSITION_CONFIG } from '../transports/FakeTransport';
import { connectedClient, createClient, failNextWrites, tick } from '../testing/fixtures';
import { seededRandom } from '../testing/seededRandom';

const { Config_DeviceConfig_Role: Role, Config_DeviceConfig_RebroadcastMode: Rebroadcast } = Config;
const Region = Config.Config_LoRaConfig_RegionCode;
const GpsMode = Config.Config_PositionConfig_GpsMode;

const cases = (msgs: readonly AdminMessage[]) =>
  msgs.map((m) =>
    m.payloadVariant.case === 'setConfig'
      ? `setConfig:${m.payloadVariant.value.payloadVariant.case}`
      : m.payloadVariant.case,
  );

const channelsOf = (msgs: readonly AdminMessage[]) =>
  msgs
    .filter((m) => m.payloadVariant.case === 'setChannel')
    .map((m) => m.payloadVariant.value as Channel.Channel);

function configOf<K extends 'lora' | 'position' | 'device'>(
  msgs: readonly AdminMessage[],
  kind: K,
) {
  const m = msgs.find(
    (x) =>
      x.payloadVariant.case === 'setConfig' && x.payloadVariant.value.payloadVariant.case === kind,
  );
  return (m?.payloadVariant.value as Config.Config | undefined)?.payloadVariant.value as
    Extract<Config.Config['payloadVariant'], { case: K }>['value'] | undefined;
}

/** Every set_* the radio got sat inside a begin/commit (or was a lone channel precision write). */
function writesOutsideTransactions(log: readonly AdminMessage[]): string[] {
  let open = false;
  const outside: string[] = [];
  for (const m of log) {
    const c = m.payloadVariant.case;
    if (c === 'beginEditSettings') open = true;
    else if (c === 'commitEditSettings') open = false;
    else if (!open && c !== 'setChannel') outside.push(cases([m])[0]!);
  }
  return outside;
}

const party = generatePartyChannelSet({ random: seededRandom(3) });
const CLUB_KEY = base64UrlEncode(new Uint8Array(32).fill(7));
const club = clubChannelSet(CLUB_KEY);

/** A radio's state as it would be right after taking `plan` (for idempotency checks). */
function radioAfter(
  msgs: readonly AdminMessage[],
  base: CurrentRadioConfig = {},
): CurrentRadioConfig {
  const channels = new Map(base.channels ?? []);
  for (const c of channelsOf(msgs)) channels.set(c.index, c);
  const owner = msgs.find((m) => m.payloadVariant.case === 'setOwner')?.payloadVariant.value as
    { longName: string; shortName: string } | undefined;
  return {
    ...base,
    channels,
    lora: configOf(msgs, 'lora') ?? base.lora!,
    position: configOf(msgs, 'position') ?? base.position!,
    device: configOf(msgs, 'device') ?? base.device!,
    ...(owner ? { owner } : {}),
  };
}

describe('the hunt radio profile (buildProvisioningMessages)', () => {
  it('first write: begin, 8 channels, lora, position, device, commit', () => {
    const msgs = buildProvisioningMessages(planFromChannelSet(party));
    expect(cases(msgs)).toEqual([
      'beginEditSettings',
      ...Array(MAX_CHANNELS).fill('setChannel'),
      'setConfig:lora',
      'setConfig:position',
      'setConfig:device',
      'commitEditSettings',
    ]);
  });

  it('puts the group channel PRIMARY and disables the rest; positions only while checked in', () => {
    const out = channelsOf(buildProvisioningMessages(planFromChannelSet(club)));
    expect(out.map((c) => c.index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(out[0]).toMatchObject({ role: Channel.Channel_Role.PRIMARY });
    expect(out[0]!.settings).toMatchObject({ name: 'Club', psk: club.settings[0]!.psk });
    // Checked out: no channel shares positions, so firmware sends none.
    expect(out[0]!.settings!.moduleSettings!.positionPrecision).toBe(0);
    for (const c of out.slice(1)) expect(c.role).toBe(Channel.Channel_Role.DISABLED);

    const sharing = channelsOf(
      buildProvisioningMessages({ ...planFromChannelSet(club), sharingLocation: true }),
    );
    expect(sharing[0]!.settings!.moduleSettings!.positionPrecision).toBe(HUNT_POSITION_PRECISION);
  });

  it('club + party: the party is SECONDARY; only the hunt channel shares positions', () => {
    const out = channelsOf(
      buildProvisioningMessages({
        ...planFromChannelSet(club),
        channels: [club.settings[0]!, party.settings[0]!],
        sharingLocation: true,
      }),
    );
    expect(out[0]!.settings!.moduleSettings!.positionPrecision).toBe(HUNT_POSITION_PRECISION);
    expect(out[1]).toMatchObject({ role: Channel.Channel_Role.SECONDARY });
    expect(out[1]!.settings!.moduleSettings!.positionPrecision).toBe(0);
  });

  it.each([Role.TRACKER, Role.CLIENT_HIDDEN, Role.CLIENT_MUTE, Role.SENSOR, Role.ROUTER])(
    'makes a radio with role %s a CLIENT that relays everything and announces itself',
    (role) => {
      const msgs = buildProvisioningMessages({
        ...planFromChannelSet(club),
        current: {
          device: create(Config.Config_DeviceConfigSchema, {
            role,
            rebroadcastMode: Rebroadcast.LOCAL_ONLY,
            nodeInfoBroadcastSecs: 0,
            buttonGpio: 38,
          }),
        },
      });
      expect(configOf(msgs, 'device')).toMatchObject({
        role: Role.CLIENT,
        rebroadcastMode: Rebroadcast.ALL,
        nodeInfoBroadcastSecs: HUNT_NODE_INFO_BROADCAST_SECS,
        buttonGpio: 38, // not ours: kept
      });
    },
  );

  it('read-modify-write: keeps the radio region and every field the profile does not own', () => {
    const msgs = buildProvisioningMessages({
      ...planFromChannelSet(club),
      current: {
        lora: create(Config.Config_LoRaConfigSchema, {
          region: Region.EU_868,
          usePreset: true,
          modemPreset: Config.Config_LoRaConfig_ModemPreset.MEDIUM_FAST,
          hopLimit: 0,
          txEnabled: false,
          txPower: 10,
          frequencyOffset: 1.5,
          sx126xRxBoostedGain: true,
          ignoreIncoming: [5],
          paFanDisabled: true,
        }),
        position: create(Config.Config_PositionConfigSchema, {
          rxGpio: 34,
          txGpio: 12,
          positionBroadcastSecs: 3600,
          fixedPosition: true,
        }),
        device: create(Config.Config_DeviceConfigSchema, {
          role: Role.TRACKER,
          nodeInfoBroadcastSecs: 7200,
        }),
      },
    });
    expect(configOf(msgs, 'lora')).toMatchObject({
      region: Region.EU_868, // where the radio is: never moved to the club's
      usePreset: true,
      modemPreset: Config.Config_LoRaConfig_ModemPreset.LONG_FAST, // the club's
      hopLimit: 3,
      txEnabled: true,
      txPower: 10,
      frequencyOffset: 1.5,
      sx126xRxBoostedGain: true,
      ignoreIncoming: [5],
      paFanDisabled: true,
    });
    expect(configOf(msgs, 'position')).toMatchObject({
      ...RECOMMENDED_POSITION_CONFIG,
      rxGpio: 34,
      txGpio: 12,
      fixedPosition: false,
    });
    expect(configOf(msgs, 'device')!.nodeInfoBroadcastSecs).toBe(7200); // within firmware's range
  });

  it('a radio with no region gets none guessed: the hunter must set it', () => {
    const run = () =>
      buildProvisioningMessages({
        ...planFromChannelSet(club),
        current: { lora: create(Config.Config_LoRaConfigSchema, { region: Region.UNSET }) },
      });
    expect(run).toThrow(RadioProfileError);
    expect(run).toThrow(expect.objectContaining({ code: 'region-unset' }));
  });

  it('keeps gps_mode NOT_PRESENT on a radio without GPS (the phone stands in for it)', () => {
    const msgs = buildProvisioningMessages({
      ...planFromChannelSet(club),
      current: {
        position: create(Config.Config_PositionConfigSchema, { gpsMode: GpsMode.NOT_PRESENT }),
      },
    });
    expect(configOf(msgs, 'position')!.gpsMode).toBe(GpsMode.NOT_PRESENT);
  });

  it('is idempotent: a radio that matches gets nothing; a check-in is one lone set_channel', () => {
    const plan = { ...planFromChannelSet(club), owner: { longName: 'Dale', shortName: 'DE' } };
    const first = buildProvisioningMessages(plan);
    expect(cases(first)).toContain('setOwner');
    expect(cases(first).at(-1)).toBe('commitEditSettings');
    const radio = radioAfter(first);
    expect(buildProvisioningMessages({ ...plan, current: radio })).toEqual([]);

    // Check-in: only the hunt channel's precision changes, which firmware saves without a reboot.
    const checkIn = buildProvisioningMessages({ ...plan, current: radio, sharingLocation: true });
    expect(cases(checkIn)).toEqual(['setChannel']);
    expect(channelsOf(checkIn)[0]!.settings!.moduleSettings!.positionPrecision).toBe(
      HUNT_POSITION_PRECISION,
    );
    // What each takes: nothing, a lone set_channel (no reboot), a transaction (a reboot).
    expect(provisioningWrite({ ...plan, current: radio })).toBe('none');
    expect(provisioningWrite({ ...plan, current: radio, sharingLocation: true })).toBe('precision');
    expect(provisioningWrite(plan)).toBe('reboot');
  });

  it('rejects plans firmware would refuse or change', () => {
    expect(() => buildProvisioningMessages({ channels: [], lora: party.loraConfig! })).toThrow(
      RangeError,
    );
    expect(() =>
      buildProvisioningMessages({
        channels: Array(9).fill(party.settings[0]),
        lora: party.loraConfig!,
      }),
    ).toThrow(RangeError);
    expect(() =>
      buildProvisioningMessages({ ...planFromChannelSet(party), huntChannelIndex: 1 }),
    ).toThrow(RangeError);
    const shortKey = create(Channel.ChannelSettingsSchema, {
      name: 'Club',
      psk: new Uint8Array(5),
    });
    expect(() => buildProvisioningMessages({ channels: [shortKey] })).toThrow(RadioProfileError);
    const longName = create(Channel.ChannelSettingsSchema, {
      name: 'A very long name',
      psk: new Uint8Array(32),
    });
    expect(() => buildProvisioningMessages({ channels: [longName] })).toThrow(RadioProfileError);
    expect(() =>
      planFromChannelSet(create(AppOnly.ChannelSetSchema, { settings: party.settings })),
    ).toThrow();
  });

  it('does not mutate the input channel settings', () => {
    const before = party.settings[0]!.moduleSettings?.positionPrecision;
    buildProvisioningMessages({ ...planFromChannelSet(party), sharingLocation: false });
    expect(party.settings[0]!.moduleSettings?.positionPrecision).toBe(before);
  });
});

describe('MeshClient.provision over a radio that behaves like stock firmware', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('scan a join QR: one transaction, one reboot, and the radio holds the profile', async () => {
    const { radio, client } = await connectedClient({ position: STOCK_POSITION_CONFIG });
    const { channelSet } = decodeJoinUrl(
      encodeJoinUrl({ channelSet: party, target: { kind: 'party', partyId: 'p1' } }),
    );
    const done = client.provision(planFromChannelSet(channelSet));
    await tick(13 * 250);
    // Only what differs from the stock radio: its channel 0 and the position settings.
    await expect(done).resolves.toEqual({ written: 4 });
    expect(cases(radio.adminLog)).toEqual([
      'beginEditSettings',
      'setChannel',
      'setConfig:position',
      'commitEditSettings',
    ]);

    expect(radio.reboots).toBe(1);
    expect(radio.violations).toEqual([]);
    expect(writesOutsideTransactions(radio.adminLog)).toEqual([]);
    expect(radio.channels[0]?.settings?.psk).toEqual(party.settings[0]!.psk);
    expect(radio.channels[1]?.role).toBe(Channel.Channel_Role.DISABLED);
    // Board GPS pins survived; the new channel came back in the handshake after the reboot.
    expect(radio.position.rxGpio).toBe(34);
    expect(client.channels.get(0)?.settings?.name).toBe('Party');
    expect(client.isReady).toBe(true);

    // At the next connect nothing differs: nothing is written, nothing reboots.
    await expect(client.provision(planFromChannelSet(channelSet))).resolves.toEqual({
      written: 0,
    });
    expect(radio.reboots).toBe(1);
  });

  it('the owner and the club profile at the same moment never cut each other (one at a time)', async () => {
    // As at link-ready: OwnerSync writes the name while the services put the club on. The radio
    // reboots 1.5 s after each commit, as a real one does.
    const radio = new FakeRadio({
      nodeNum: 0xa11ce001,
      rebootMs: 1_500,
      position: STOCK_POSITION_CONFIG,
    });
    const client = createClient(radio);
    await client.connect();
    await tick();

    const owner = client.setOwner({ longName: 'Dale Earl', shortName: 'DE' });
    const profile = client.provision(planFromChannelSet(club));
    for (let t = 0; t < 30_000; t += 500) await tick(500);
    await expect(owner).resolves.toEqual({ written: 3 });
    await expect(profile).resolves.toEqual({ written: 4 });

    expect(writesOutsideTransactions(radio.adminLog)).toEqual([]);
    expect(radio.violations).toEqual([]);
    expect(radio.reboots).toBe(2);
    expect(radio.user).toMatchObject({ longName: 'Dale Earl', shortName: 'DE' });
    expect(radio.channels[0]).toMatchObject({ role: Channel.Channel_Role.PRIMARY });
    expect(radio.channels[0]!.settings).toMatchObject({ name: 'Club', psk: club.settings[0]!.psk });
    expect(radio.canTransmit).toBe(true);
    expect(client.matchesPlan(planFromChannelSet(club))).toBe(true);
  });

  it('a write the link fails mid-transaction (link still up): none of the rest is sent', async () => {
    const { radio, client } = await connectedClient({ position: STOCK_POSITION_CONFIG });
    const done = client.provision(planFromChannelSet(club));
    await tick(100); // begin written; channel 0, position and commit still queued
    failNextWrites(radio);
    for (let t = 0; t < 15_000; t += 500) await tick(500);

    await expect(done).resolves.toMatchObject({
      failed: { status: 'failed', reason: 'WRITE_FAILED' },
    });
    expect(cases(radio.adminLog)).toEqual(['beginEditSettings']);
    expect(radio.reboots).toBe(0);
    expect(client.isReady).toBe(true);
    // Trying again puts the whole profile on, in one transaction.
    const again = client.provision(planFromChannelSet(club));
    for (let t = 0; t < 10_000; t += 500) await tick(500);
    await expect(again).resolves.toEqual({ written: 4 });
    expect(writesOutsideTransactions(radio.adminLog)).toEqual([]);
    expect(radio.channels[0]!.settings!.name).toBe('Club');
  });

  it('a link drop mid-transaction: the rest is never sent outside it, and it reports failure', async () => {
    const { radio, client } = await connectedClient({ position: STOCK_POSITION_CONFIG });
    const done = client.provision(planFromChannelSet(club));
    await tick(250); // begin and channel 0 written; position and commit still queued
    radio.dropLink();
    await tick(1_000);
    radio.restoreLink();
    for (let t = 0; t < 15_000; t += 500) await tick(500);

    await expect(done).resolves.toMatchObject({ failed: { status: 'failed' } });
    expect(writesOutsideTransactions(radio.adminLog)).toEqual([]);
    // The half-written transaction never reached flash: a reboot brings back the old channels.
    radio.reboot();
    await tick();
    expect(radio.channels[0]!.settings!.name).toBe('Test');
    // Trying again puts the whole profile on.
    const again = client.provision(planFromChannelSet(club));
    for (let t = 0; t < 10_000; t += 500) await tick(500);
    await expect(again).resolves.toEqual({ written: 4 });
    expect(radio.channels[0]!.settings!.name).toBe('Club');
  });
});
