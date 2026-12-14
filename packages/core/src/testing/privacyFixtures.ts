// Set-up shared by core's location privacy tests. Not for production code.

import { CheckInMode, Protobufs, type PhonePosition } from '@huntclub/mesh';
import type { Placement, ZoneWhere } from '../placement';
import type { CheckInOptions } from '../openCheckIn';
import { LocationShare } from '../locationShare';
import { PartyService } from '../partyService';
import { MemoryPartyStore } from '../partyStore';
import { LocationPrivacy } from '../privacy';
import { HOME, T0, party, settle } from './party';
import { CLUB } from './clubFixtures';

/** Mesh ids of the test club's ground. */
export const NORTH_FARM = 2;

export const CREEK_BOTTOM = 7;

export const RIDGE = 8;

export const CREEK_STAND = 41;

/** Where each placement is (the app does this with placeAt): a fixed answer for these tests. */
export const zoneOf = (p: Placement): ZoneWhere =>
  p.mode === CheckInMode.Zone
    ? { propertyId: NORTH_FARM, zoneId: p.zoneId }
    : { propertyId: NORTH_FARM, zoneId: CREEK_BOTTOM };

/**
 * Alice and Bob in a Zone only club, radios on the club profile, each phone with a fix taken
 * `fixAgeMs` ago (default 0: just now).
 */
export async function club(
  opts: { policy?: 'exact' | 'zone'; checkIn?: Partial<CheckInOptions>; fixAgeMs?: number } = {},
) {
  const privacy = [0, 1].map(() => new LocationPrivacy({ policy: opts.policy ?? 'zone' }));
  const { phones, air } = await party({
    size: 2,
    clubModes: true,
    checkIn: (i) => ({ privacy: privacy[i]!, zoneOf, ...opts.checkIn }),
    radio: { gpsPresent: false },
  });
  const fix: PhonePosition = { lat: HOME.lat, lon: HOME.lon, time: T0 };
  const out = phones.map((p, i) => {
    const partyService = new PartyService(p.ctx, {
      store: new MemoryPartyStore(),
      clubChannelSet: CLUB,
      sharingLocation: () => p.checkIns.sharingLocation,
    });
    const share = new LocationShare(p.ctx, {
      checkIns: p.checkIns,
      applyProfile: (opts) => partyService.applyProfile(opts),
      profileWrite: (opts) => partyService.profileWrite(opts),
      phoneFix: async () => ({ ...fix, time: Date.now() - (opts.fixAgeMs ?? 0) }),
    }).start();
    return { ...p, privacy: privacy[i]!, party: partyService, share };
  });
  for (const p of out) await settle(p.party.applyProfile());
  const [alice, bob] = out as [(typeof out)[0], (typeof out)[0]];
  return { alice, bob, air };
}

export const precisions = (radio: {
  channels: readonly (Protobufs.Channel.Channel | undefined)[];
}) => radio.channels.map((c) => c?.settings?.moduleSettings?.positionPrecision ?? 0);
