// Set-up shared by the Needs you tests. Not for production code.

import type { MapPack, Member, Subscription } from '../club/club';
import { needsYou, type NeedsYouInput } from '../needsYou';
import { DAY_MS } from '../time';

export const NOW = Date.parse('2026-11-27T15:00:00Z');

export const CLUB_ID = '00000000-0000-4000-8000-00000000c1ab';

export const iso = (ms: number) => new Date(ms).toISOString();

export const STAMPS = { createdAt: iso(NOW - 30 * DAY_MS), updatedAt: iso(NOW - 30 * DAY_MS) };

export const BOUNDARY = {
  type: 'Polygon',
  coordinates: [
    [
      [-77.9, 40.8],
      [-77.8, 40.8],
      [-77.8, 40.7],
      [-77.9, 40.8],
    ],
  ],
} as NonNullable<NeedsYouInput['club']['boundary']>;

export function subscription(over: Partial<Subscription> = {}): Subscription {
  return {
    clubId: CLUB_ID,
    stripeCustomerId: 'cus_1',
    stripeSubscriptionId: 'sub_1',
    planId: 'club',
    status: 'active',
    paidThrough: iso(NOW + 200 * DAY_MS),
    ...STAMPS,
    ...over,
  };
}

export function member(n: number, over: Partial<Member> = {}): Member {
  return {
    clubId: CLUB_ID,
    userId: `user-${n}`,
    displayName: `Member ${n}`,
    initials: `M${n}`,
    role: 'member',
    ...STAMPS,
    ...over,
  };
}

export const packBase = {
  clubId: CLUB_ID,
  bounds: [-77.9, 40.7, -77.8, 40.8] as [number, number, number, number],
  minZoom: 10,
  maxZoom: 16,
  source: 'usgs-topo',
  s3Key: 'packs/x.pmtiles',
  ...STAMPS,
};

export const readyPack = (id: string, over: Partial<MapPack> = {}) =>
  ({
    ...packBase,
    id,
    status: 'ready',
    sizeBytes: 1,
    builtAt: STAMPS.createdAt,
    ...over,
  }) as MapPack;

/** A club with nothing to do: paid, a property line, a pack, members, nobody leaving. */
export const settled = (over: Partial<NeedsYouInput> = {}): NeedsYouInput => ({
  club: { boundary: BOUNDARY },
  subscription: subscription(),
  members: [member(1, { role: 'admin' }), member(2)],
  invites: [],
  mapPacks: [readyPack('p1')],
  now: NOW,
  ...over,
});

export const kinds = (input: NeedsYouInput) => needsYou(input).map((item) => item.kind);
