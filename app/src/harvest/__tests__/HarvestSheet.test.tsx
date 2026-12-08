// Log a harvest under the club's location policy (docs/SPEC.md "Location privacy"): under Zone
// only a share sends the zone by default and offers Add exact spot for that one share.
import { HarvestSharer, LocationPrivacy, type ZoneWhere } from '@huntclub/core';
import {
  AppMessageType,
  CheckInMode,
  LOCATION_SHARE_CODES,
  type AppMessage,
  type MeshClient,
} from '@huntclub/mesh';
import { ADD_EXACT_SPOT, type LocationPolicy } from '@huntclub/shared';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { CheckInRadioContext, type CheckInRadio } from '../../checkin/CheckInRadio';
import type { SqlDatabase } from '../../db/types';
import { UNNAMED_STAND } from '../../map/labels';
import { checkedInRadio } from '../../test-utils/checkInFixtures';
import { createMigratedTestDatabase } from '../../test-utils/nodeSqlite';
import { HarvestRadioContext, type HarvestRadio } from '../HarvestRadio';
import { HarvestSheet } from '../HarvestSheet';
import { listHarvests } from '../harvests';

let mockDb: SqlDatabase;
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));

const PIN = { lat: 46.358, lon: -94.2 };
const CREEK_STAND = 41;
/** Where the phone puts Creek Stand (placeAt in the app): Creek Bottom on North Farm. */
const CREEK_BOTTOM: ZoneWhere = { propertyId: 2, zoneId: 9 };

beforeEach(async () => {
  mockDb = await createMigratedTestDatabase();
});

/** Checked in at Creek Stand in a club, with the real sharer over a radio that records sends. */
function setup(policy: LocationPolicy, showExact = false) {
  const privacy = new LocationPrivacy({ policy, showExact });
  const sent: AppMessage[] = [];
  const client = {
    myNodeNum: 0x1234,
    sendAppMessage: (message: AppMessage) => {
      sent.push(message);
      return { id: 1, result: Promise.resolve({ status: 'sent' }) };
    },
  } as unknown as MeshClient;
  const base = checkedInRadio('club', {
    mode: CheckInMode.Stand,
    standId: CREEK_STAND,
    pin: PIN,
  });
  const checkInRadio: CheckInRadio = {
    ...base,
    sharing: {
      privacy,
      share: null,
      policyWaiting: false,
      current: base.checkIns.current,
      on: () => () => undefined,
    },
  };
  const harvestRadio: HarvestRadio = {
    sharer: new HarvestSharer(
      { client },
      { privacy, checkIns: base.checkIns, zoneOf: () => CREEK_BOTTOM },
    ),
    audience: 'club',
    channelOf: () => 0,
    names: { zone: (id) => (id === CREEK_BOTTOM.zoneId ? 'Creek Bottom' : undefined) },
  };
  return { privacy, sent, checkInRadio, harvestRadio };
}

async function show({ checkInRadio, harvestRadio }: ReturnType<typeof setup>) {
  await render(
    <CheckInRadioContext.Provider value={checkInRadio}>
      <HarvestRadioContext.Provider value={harvestRadio}>
        <HarvestSheet visible onClose={() => undefined} />
      </HarvestRadioContext.Provider>
    </CheckInRadioContext.Provider>,
  );
}

/** Picks Deer, shares with the club and saves; returns the HarvestShare that went out. */
async function shareDeer(sent: AppMessage[], beforeSave?: () => Promise<void>) {
  await fireEvent.press(screen.getByRole('button', { name: /^Deer/ }));
  await fireEvent.press(screen.getByRole('tab', { name: /^Club/ }));
  await beforeSave?.();
  await fireEvent.press(screen.getByRole('button', { name: /^Save harvest/ }));
  await screen.findByText('Saved and shared with your club.');
  const shares = sent.filter((m) => m.type === AppMessageType.HarvestShare);
  expect(shares).toHaveLength(1);
  return shares[0]!;
}

describe('Log a harvest under Zone only', () => {
  it('says the club sees the zone and sends no pin or stand', async () => {
    const s = setup('zone');
    await show(s);
    await fireEvent.press(screen.getByRole('tab', { name: /^Club/ }));
    expect(screen.getByText('Your club sees: Creek Bottom')).toBeTruthy();
    expect(screen.getByRole('switch', { name: ADD_EXACT_SPOT })).not.toBeChecked();

    const share = await shareDeer(s.sent);
    expect(share).toMatchObject({ ...CREEK_BOTTOM, share: LOCATION_SHARE_CODES.zone });
    expect(share).not.toHaveProperty('pin');
    expect(share).not.toHaveProperty('standId');
    // The phone's own log keeps the spot: private, on this phone.
    expect((await listHarvests(mockDb))[0]).toMatchObject({ pin: PIN, sharedWith: 'club' });
  });

  it('Add exact spot sends the stand and pin for that one share, then turns off', async () => {
    const s = setup('zone');
    await show(s);
    const share = await shareDeer(s.sent, async () => {
      await fireEvent(screen.getByRole('switch', { name: ADD_EXACT_SPOT }), 'press');
      expect(screen.getByText(`Your club sees: ${UNNAMED_STAND}`)).toBeTruthy();
    });
    expect(share).toMatchObject({ standId: CREEK_STAND, pin: PIN });
    expect(share).not.toHaveProperty('share');
    // The next harvest starts from the zone again.
    await fireEvent.press(screen.getByRole('tab', { name: /^Club/ }));
    expect(screen.getByRole('switch', { name: ADD_EXACT_SPOT })).not.toBeChecked();
  });

  it('with Show my exact location on, the share is exact and nothing is offered', async () => {
    const s = setup('zone', true);
    await show(s);
    await fireEvent.press(screen.getByRole('tab', { name: /^Club/ }));
    expect(screen.queryByText(ADD_EXACT_SPOT)).toBeNull();
    expect(screen.queryByText(/sees:/)).toBeNull();
    // Turned off while the sheet is open: the zone line and the switch come back.
    await act(async () => s.privacy.setShowExact(false));
    expect(screen.getByText('Your club sees: Creek Bottom')).toBeTruthy();
  });

  it('under Exact nothing changes: no zone line, no switch, the stand and pin go', async () => {
    const s = setup('exact');
    await show(s);
    await fireEvent.press(screen.getByRole('tab', { name: /^Club/ }));
    expect(screen.queryByText(ADD_EXACT_SPOT)).toBeNull();
    expect(screen.queryByText(/sees:/)).toBeNull();
    const share = await shareDeer(s.sent);
    expect(share).toMatchObject({ standId: CREEK_STAND, pin: PIN });
    expect(share).not.toHaveProperty('share');
  });
});
