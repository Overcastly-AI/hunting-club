// Characterization tests (docs/QUALITY_BAR.md section 8) pinning what RadioServices does today,
// ahead of splitting it: the club link key, the free party's defaults, how putting the hunt radio
// profile on the radio reports and retries, names for every mesh view, and an Ask for a Hand when
// the phone's own fix fails. A change here is a change of behaviour.
import { CORE_CONFIG, PartyError } from '@huntclub/core';
import { onAir, party } from '@huntclub/core/testing';
import { AppMessageType, CheckInMode, generatePartyChannelSet } from '@huntclub/mesh';
import { seededRandom, tick } from '@huntclub/mesh/testing';
import { propertyLinePolygon } from '@huntclub/shared';

import {
  clubChannelOf,
  disposeServices,
  testClub,
  testServices,
  trackServices,
} from '../../test-utils/radioServices';
import { RadioServices } from '../RadioServices';
import { clubLinkKey } from '../radioServicesOptions';
import type { RadioSetupStatus } from '../radioSetup';

beforeEach(() => jest.useFakeTimers());
afterEach(() => {
  disposeServices();
  jest.useRealTimers();
});

const HOUR = 60 * 60_000;
const HOME_FARM = propertyLinePolygon([
  [-90.01, 39.99],
  [-89.99, 39.99],
  [-89.99, 40.01],
  [-90.01, 40.01],
]);

/** Every radio setup status the services report from now on. */
function setupStatuses(s: RadioServices): RadioSetupStatus[] {
  const seen: RadioSetupStatus[] = [];
  s.on('change', () => {
    if (seen.at(-1) !== s.radioSetup) seen.push(s.radioSetup);
  });
  return seen;
}

/** The radio's link drops and comes back: a new handshake, a new 'ready'. */
async function relink(radio: Awaited<ReturnType<typeof testServices>>['radio']) {
  radio.dropLink();
  radio.restoreLink();
  await tick(10_000);
}

describe('clubLinkKey: what a club reload cannot change in place', () => {
  it('is the party without a club, else the club and whether its channels are here', () => {
    expect(clubLinkKey(null)).toBe('party');
    expect(clubLinkKey(undefined)).toBe('party');
    const club = testClub();
    expect(clubLinkKey(club)).toBe(`club:${club.clubId}:channels`);
    expect(clubLinkKey({ ...club, channelSet: undefined })).toBe(`club:${club.clubId}:no-channels`);
  });
});

describe('RadioServices with no options: a free party', () => {
  it('has no club views, the default grace time and no club senders', async () => {
    const { phones } = await party({ size: 2 });
    const s = trackServices(new RadioServices(phones[0]!.client));
    expect(s.checkInRadio).toEqual({
      checkIns: s.checkIns,
      audience: 'party',
      graceMinutes: CORE_CONFIG.overdue.graceMinutes,
    });
    expect(s.boardRadio).toMatchObject({
      stands: [],
      graceMinutes: CORE_CONFIG.overdue.graceMinutes,
    });
    expect(s.mapRadio).not.toHaveProperty('stands');
    expect([s.standList, s.zonePresence]).toEqual([null, null]);
    expect(s.safetyRadio.audience).toBe('party');
    expect(s.chatRadio.channelOf('party')).toBe(0);
  });
});

describe('RadioServices putting the hunt radio profile on the radio', () => {
  it('reports checking, then applied, for a club radio that had other channels', async () => {
    const { s } = await testServices(testClub());
    expect(s.radioSetup).toBe('checking');
    const seen = setupStatuses(s);
    expect(await clubChannelOf(s)).toBe('applied');
    // The radio reboots onto the new channels; its next connect, queued behind the write, checks
    // again and finds it done. Intended (decided after #466): the check after the reboot confirms
    // the radio kept the write, and the screens treat 'applied' and 'already' alike (no notice).
    expect(seen).toEqual(['applied', 'already']);
  });

  it('says the region is unset when the radio has none for the hunter to pick', async () => {
    const { s } = await testServices(testClub());
    jest.spyOn(s.party, 'radioMatchesProfile').mockReturnValue(false);
    jest
      .spyOn(s.party, 'applyProfile')
      .mockRejectedValue(new PartyError('region-unset', 'Set the region'));
    expect(await clubChannelOf(s)).toBe('region-unset');
    expect(s.radioSetup).toBe('region-unset');
  });
});

describe('RadioServices retrying a radio profile that fails', () => {
  it('tries at each connect up to 3 times, then only on Try again', async () => {
    const { s, radio } = await testServices(testClub());
    jest.spyOn(s.party, 'radioMatchesProfile').mockReturnValue(false);
    const apply = jest.spyOn(s.party, 'applyProfile').mockRejectedValue(new Error('write failed'));
    expect(await clubChannelOf(s)).toBe('failed');
    await relink(radio);
    await relink(radio);
    expect(apply).toHaveBeenCalledTimes(3);
    // A fourth connect tries nothing: the status stays failed.
    await relink(radio);
    expect(apply).toHaveBeenCalledTimes(3);
    expect(s.radioSetup).toBe('failed');

    apply.mockResolvedValue(undefined);
    const retried = s.retryRadioSetup();
    await tick(10_000);
    await expect(retried).resolves.toBe('applied');
    expect(apply).toHaveBeenCalledTimes(4);
  });
});

describe("RadioServices following a party's hidden club channels (setClub)", () => {
  const hidden = generatePartyChannelSet({ random: seededRandom(7), name: 'Other' });

  it('checks the radio again only when the hidden channels really changed', async () => {
    const { s } = await testServices(undefined, { hiddenClubChannels: [hidden] });
    await clubChannelOf(s);
    // A reload with the same channels in a new array: nothing to check.
    expect(s.setClub({ hiddenClubChannels: [{ ...hidden }] })).toBe(true);
    expect(s.radioSetup).not.toBe('checking');
    // Another club's channels hidden too: checked again.
    const another = generatePartyChannelSet({ random: seededRandom(8), name: 'Another' });
    expect(s.setClub({ hiddenClubChannels: [hidden, another] })).toBe(true);
    expect(s.radioSetup).toBe('checking');
    expect(await clubChannelOf(s)).toBe('already');
  });
});

describe('RadioServices names on every mesh view', () => {
  const zoned = () =>
    testClub({
      zones: [{ meshId: 4, name: 'North 40' }],
      properties: [{ meshId: 2, name: 'Home Farm', boundary: HOME_FARM }],
    });

  it("names the club's stands, zones and properties, and counts its properties", async () => {
    const { s } = await testServices(zoned());
    expect([s.names.stand?.(1), s.names.zone?.(4), s.names.property?.(2)]).toEqual([
      'Creek Stand',
      'North 40',
      'Home Farm',
    ]);
    expect(s.names.propertyCount).toBe(1);
    expect(s.names.zone?.(99)).toBeUndefined();
  });

  it('asks the names it was given first', async () => {
    const names = { zone: (id: number) => (id === 4 ? 'Saved name' : undefined) };
    const { s } = await testServices(zoned(), { names });
    expect([s.names.zone?.(4), s.names.property?.(2)]).toEqual(['Saved name', 'Home Farm']);
  });

  it("gives Check In our own node, and others' names", async () => {
    const { s, client } = await testServices(testClub());
    expect(s.checkInRadio.club?.me?.()).toBe(client.myNodeNum);
    expect(s.checkInRadio.club?.nameOf(0x0bad)).toBe('!bad');
  });
});

describe('RadioServices Ask for a Hand when the phone cannot find where it is', () => {
  it('goes at once, and every copy goes without a pin', async () => {
    const phoneFix = () => Promise.reject(new Error('location services off'));
    const { s, air } = await testServices(undefined, { phoneFix });
    s.help.ask();
    await tick(HOUR);
    const copies = onAir(air, AppMessageType.HelpRequest);
    expect(copies.length).toBeGreaterThan(1);
    for (const copy of copies) expect(copy).not.toHaveProperty('pin');
  });
});

describe('RadioServices under Zone only with no fix anywhere', () => {
  const zoneOnly = async () => {
    const services = await testServices(testClub({ locationPolicy: 'zone' }));
    await clubChannelOf(services.s);
    return services;
  };
  const dwell = () =>
    tick(CORE_CONFIG.zonePresence.dwellMs + 3 * CORE_CONFIG.zonePresence.fixEveryMs);

  it('on the move, never says a zone, and where is unknown (no radio GPS, no phone fix)', async () => {
    const { s, air } = await zoneOnly();
    s.checkIns.checkIn({ mode: CheckInMode.Moving });
    await dwell();
    expect(s.checkIns.share).toBe('zone');
    expect(s.checkIns.current?.where).toBeUndefined();
    const sent = onAir(air, AppMessageType.CheckIn);
    expect(sent).toHaveLength(1);
    for (const field of ['pin', 'propertyId', 'zoneId']) expect(sent[0]).not.toHaveProperty(field);
  });

  it('from a zone to On the move, keeps the zone, so the party still sees where the hunter is', async () => {
    const { s, air } = await zoneOnly();
    s.checkIns.checkIn({ mode: CheckInMode.Zone, zoneId: 1 });
    await dwell();
    s.checkIns.checkIn({ mode: CheckInMode.Moving });
    await dwell();
    expect(s.checkIns.current?.where).toEqual({ zoneId: 1 });
    const sent = onAir(air, AppMessageType.CheckIn);
    expect(sent.at(-1)).toMatchObject({ mode: CheckInMode.Moving, zoneId: 1 });
  });
});
