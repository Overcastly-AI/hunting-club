import { fromBinary } from '@bufbuild/protobuf';

import { decodeAdmin } from '../codec/radio';
import { Mesh, Portnums } from '../protobufs';
import {
  OWNER_WIRE_LIMITS,
  fitUtf8,
  ownerMessages,
  ownerFromProfile,
  profileFromOwner,
} from '../owner';
import { connectedClient, tick } from '../testing/fixtures';

describe('ownerFromProfile', () => {
  it('passes short names through', () => {
    expect(ownerFromProfile({ displayName: 'Dale Earl', initials: 'DE' })).toEqual({
      longName: 'Dale Earl',
      shortName: 'DE',
    });
  });

  it('cuts to the radio byte limits on whole characters', () => {
    const owner = ownerFromProfile({ displayName: 'é'.repeat(40), initials: 'ÉÉÉ' });
    expect(owner.longName).toBe('é'.repeat(19)); // 38 bytes; a 20th would be 40
    expect(owner.shortName).toBe('ÉÉ'); // 4 bytes
    expect(fitUtf8('x'.repeat(40), OWNER_WIRE_LIMITS.longNameBytes)).toHaveLength(39);
    expect(fitUtf8('🦌a', 3)).toBe(''); // never splits a 4-byte character
  });
});

describe('profileFromOwner', () => {
  it('suggests the name someone gave the radio, with its short name as initials', () => {
    expect(profileFromOwner({ longName: ' Dale  Earl ', shortName: 'de' })).toEqual({
      displayName: 'Dale Earl',
      initials: 'DE',
    });
  });

  it('suggests initials from the name when the short name is not valid initials', () => {
    expect(profileFromOwner({ longName: 'Dale Earl', shortName: '🦌' })).toEqual({
      displayName: 'Dale Earl',
      initials: 'DE',
    });
  });

  it('ignores the stock firmware name, no name, and names that break the shared rules', () => {
    expect(profileFromOwner({ longName: 'Meshtastic 1a2b', shortName: '1a2b' })).toBeNull();
    expect(profileFromOwner({ shortName: 'DE' })).toBeNull();
    expect(profileFromOwner(null)).toBeNull();
    expect(profileFromOwner({ longName: 'Dale 🦌', shortName: 'DE' })).toBeNull();
  });

  it('round-trips a profile written to the radio', () => {
    const profile = { displayName: 'Jake Smith', initials: 'JS' };
    expect(profileFromOwner(ownerFromProfile(profile))).toEqual(profile);
  });
});

/**
 * The set-up every describe of this name runs:
 * setOwner
 */
function setownerHooks(): void {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
}

describe('setOwner', () => {
  setownerHooks();
  it('writes the owner inside one settings transaction, never licensed', () => {
    const msgs = ownerMessages({}, { longName: 'Dale', shortName: 'DE' });
    expect(msgs.map((m) => m.payloadVariant.case)).toEqual([
      'beginEditSettings',
      'setOwner',
      'commitEditSettings',
    ]);
    expect(msgs[1]!.payloadVariant.value).toMatchObject({
      longName: 'Dale',
      shortName: 'DE',
      isLicensed: false,
    });
  });

  it('writes nothing when the radio already carries the owner', () => {
    const owner = { longName: 'Dale', shortName: 'DE' };
    expect(ownerMessages({ owner }, owner)).toEqual([]);
    // Licensed (ham) mode strips channel keys: it is switched off even with the same names.
    expect(ownerMessages({ owner: { ...owner, isLicensed: true } }, owner)).toHaveLength(3);
  });

  it('writes the owner to our own radio with one reboot, and waits for it', async () => {
    const { radio, client } = await connectedClient();
    const done = client.setOwner({ longName: 'Dale Earl', shortName: 'DE' });
    await tick(1_000);
    const packets = radio.sentPackets();
    expect(packets.every((p) => p.to === radio.nodeNum)).toBe(true);
    expect(
      packets.map(
        (p) => decodeAdmin((p.payloadVariant.value as Mesh.Data).payload).payloadVariant.case,
      ),
    ).toEqual(['beginEditSettings', 'setOwner', 'commitEditSettings']);
    expect(radio.user).toMatchObject({ longName: 'Dale Earl', shortName: 'DE' });
    expect(radio.reboots).toBe(1);
    expect(radio.violations).toEqual([]);
    await expect(done).resolves.toEqual({ written: 3 });
    expect(client.isReady).toBe(true);
    // Again: the radio carries it already, so nothing is written and nothing reboots.
    await expect(client.setOwner({ longName: 'Dale Earl', shortName: 'DE' })).resolves.toEqual({
      written: 0,
    });
    expect(radio.reboots).toBe(1);
  });
});

describe('setOwner', () => {
  setownerHooks();
  it('shares the new name in the node info we send', async () => {
    const { radio, client } = await connectedClient();
    // Our own node takes the name at once; the write to the radio runs on.
    void client.setOwner({ longName: 'Dale Earl', shortName: 'DE' });
    expect(client.nodes.get(client.myNodeNum)?.user).toMatchObject({
      longName: 'Dale Earl',
      shortName: 'DE',
      id: radio.user.id,
    });
    client.sendNodeInfo();
    await tick(500);
    const info = radio
      .sentPackets()
      .map((p) => p.payloadVariant.value as Mesh.Data)
      .find((d) => d.portnum === Portnums.PortNum.NODEINFO_APP)!;
    expect(fromBinary(Mesh.UserSchema, info.payload)).toMatchObject({ longName: 'Dale Earl' });
  });
});
