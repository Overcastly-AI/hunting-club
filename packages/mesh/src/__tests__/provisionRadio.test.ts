// MeshClient.provision over a radio that behaves like stock firmware.

import { Channel } from '../protobufs';
import { planFromChannelSet, type AdminMessage } from '../provisioning';
import { decodeJoinUrl, encodeJoinUrl } from '../codec/joinUrl';
import { FakeRadio, STOCK_POSITION_CONFIG } from '../transports/FakeTransport';
import { connectedClient, createClient, failNextWrites, tick } from '../testing/fixtures';

import { cases, club, party } from '../testing/provisioningFixtures';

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

/**
 * The set-up every describe of this name runs:
 * MeshClient.provision over a radio that behaves like stock firmware
 */
function meshclientProvisionOverHooks(): void {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
}

describe('MeshClient.provision over a radio that behaves like stock firmware', () => {
  meshclientProvisionOverHooks();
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
});

describe('MeshClient.provision over a radio that behaves like stock firmware', () => {
  meshclientProvisionOverHooks();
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
});

describe('MeshClient.provision over a radio that behaves like stock firmware', () => {
  meshclientProvisionOverHooks();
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
