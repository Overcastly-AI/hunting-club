// The map under Zone only (Location privacy): a zone-only check-in shows the zone, never a pin.
import type { MemberCheckIn } from '@huntclub/core';
import { CheckInMode } from '@huntclub/mesh';

import { MINUTE_MS } from '@huntclub/core';

import { NOW } from '../../test-utils/mapFixtures';
import { DALE } from '../../test-utils/safetyRadioFakes';
import { memberCheckIn, meshSnapshot, secondsAgo } from '../../test-utils/meshMapFixtures';
import { buildMapData } from '../meshMapData';

const names = {
  zone: (id: number) => (id === 3 ? 'Zone 3' : undefined),
  property: (id: number) => (id === 1 ? 'North Farm' : undefined),
  propertyCount: 2,
};
const zoneOnly = (extra: Partial<MemberCheckIn> = {}) =>
  memberCheckIn(DALE, CheckInMode.Moving, {
    share: 'zone',
    zoneHeardAt: NOW - MINUTE_MS,
    ...extra,
  });

describe('zone only (Location privacy)', () => {
  it('never draws a dot for a hunter sharing zone only: they are listed by zone instead', () => {
    const data = buildMapData(
      meshSnapshot({ checkIns: [zoneOnly({ propertyId: 1, zoneId: 3 })] }),
      names,
      NOW,
    );
    expect(data.hunters).toEqual([]);
    expect(data.zoneOnly).toEqual([
      {
        id: String(DALE),
        displayName: 'Dale',
        initials: 'DM',
        zoneId: 3,
        propertyId: 1,
        where: 'Zone 3',
        heardAt: NOW - MINUTE_MS,
        signal: { lastHeard: secondsAgo(90) },
      },
    ]);
  });

  it('in no zone: on the property (named with several), else off the property', () => {
    const on = buildMapData(meshSnapshot({ checkIns: [zoneOnly({ propertyId: 1 })] }), names, NOW);
    expect(on.zoneOnly?.[0]?.where).toBe('On North Farm');
    const one = buildMapData(
      meshSnapshot({ checkIns: [zoneOnly({ propertyId: 1 })] }),
      { ...names, propertyCount: 1 },
      NOW,
    );
    expect(one.zoneOnly?.[0]?.where).toBe('On the property');
    const off = buildMapData(meshSnapshot({ checkIns: [zoneOnly()] }), names, NOW);
    expect(off.zoneOnly?.[0]?.where).toBe('Off the property');
  });

  it('their Ask for a Hand open: their exact position is drawn until it ends', () => {
    const data = buildMapData(
      meshSnapshot({ checkIns: [zoneOnly({ zoneId: 3 })], helpOpen: (n) => n === DALE }),
      names,
      NOW,
    );
    expect(data.hunters.map((h) => h.position)).toEqual([{ lat: 40.79, lon: -77.86 }]);
    expect(data.zoneOnly).toBeUndefined();
  });
});

describe('zone only (Location privacy)', () => {
  it('back to exact: a position heard while they shared zone only is not drawn', () => {
    const backAt = NOW - 10_000; // Dale's position was heard 90 s ago, before it
    const data = buildMapData(
      meshSnapshot({
        checkIns: [memberCheckIn(DALE, CheckInMode.Moving, { positionsFrom: backAt })],
      }),
      names,
      NOW,
    );
    expect(data.hunters).toEqual([]);
  });
});
