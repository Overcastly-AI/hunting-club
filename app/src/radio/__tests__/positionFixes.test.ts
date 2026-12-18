// While away, even with our Ask for a Hand open, the phone is asked only when our radio has no
// fresh GPS fix of its own (the existing route); on screen, Ask for a Hand asks both and keeps the
// fresher. Checked in without a request, nothing is read while away.
import type { MeshClient, PhonePosition } from '@huntclub/mesh';

import { fakeAway } from '../../test-utils/fakeAway';
import { PositionFixes } from '../positionFixes';

const MY_NODE = 1;
const RADIO = { lat: 40, lon: -90 };
const PHONE = { lat: 40.001, lon: -90 };

/** PositionFixes over a radio whose own GPS fix is fresh (or none), the app away or not. */
function fixesWith(opts: { radioFix: boolean; away: boolean; helpOpen: boolean }) {
  const node = {
    position: { latitudeI: RADIO.lat * 1e7, longitudeI: RADIO.lon * 1e7 },
    positionAt: Date.now(),
  };
  const nodes = new Map(opts.radioFix ? [[MY_NODE, node]] : []);
  const client = { myNodeNum: MY_NODE, nodes } as unknown as MeshClient;
  const phoneFix = jest.fn(async (): Promise<PhonePosition> => ({ ...PHONE, time: Date.now() }));
  const state = { checkedIn: () => true, helpOpen: () => opts.helpOpen };
  const fixes = new PositionFixes(
    client,
    { phoneFix, away: fakeAway(opts.away) },
    () => false,
    state,
  );
  return { fixes, phoneFix };
}

describe('PositionFixes with our Ask for a Hand open', () => {
  it('away, the radio has a fresh fix: the phone is not asked', async () => {
    const { fixes, phoneFix } = fixesWith({ radioFix: true, away: true, helpOpen: true });
    await expect(fixes.findFix({ askPhone: true })).resolves.toMatchObject(RADIO);
    expect(phoneFix).not.toHaveBeenCalled();
  });

  it('away, the radio has no fix: the phone is asked', async () => {
    const { fixes, phoneFix } = fixesWith({ radioFix: false, away: true, helpOpen: true });
    await expect(fixes.findFix({ askPhone: true })).resolves.toMatchObject(PHONE);
    expect(phoneFix).toHaveBeenCalledTimes(1);
  });

  it('on screen: the phone is asked too, even with a fresh radio fix', async () => {
    const { fixes, phoneFix } = fixesWith({ radioFix: true, away: false, helpOpen: true });
    await fixes.findFix({ askPhone: true });
    expect(phoneFix).toHaveBeenCalledTimes(1);
  });
});

it('checked in without a request, away: the phone is never read', async () => {
  const { fixes, phoneFix } = fixesWith({ radioFix: false, away: true, helpOpen: false });
  await expect(fixes.phoneFix()).resolves.toBeNull();
  await expect(fixes.findFix({ askPhone: true })).resolves.toBeUndefined();
  expect(phoneFix).not.toHaveBeenCalled();
});
