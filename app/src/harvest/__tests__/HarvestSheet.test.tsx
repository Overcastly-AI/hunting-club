// Log a harvest under the club's location policy (docs/SPEC.md "Location privacy"): under Zone
// only a share sends the zone by default and offers Add exact spot for that one share.
import { AppMessageType, LOCATION_SHARE_CODES, type AppMessage } from '@huntclub/mesh';
import { ADD_EXACT_SPOT, type LocationPolicy } from '@huntclub/shared';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import type { SqlDatabase } from '../../db/types';
import { UNNAMED_STAND } from '../../map/labels';
import {
  CREEK_BOTTOM,
  CREEK_STAND,
  HARVEST_PIN as PIN,
  HarvestProviders,
  harvestSetup,
  type HarvestSetup,
} from '../../test-utils/harvestFixtures';
import { createMigratedTestDatabase } from '../../test-utils/nodeSqlite';
import { HarvestSheet } from '../HarvestSheet';
import { listHarvests } from '../harvests';
import { SHARE_COPY } from '../ShareChoice';

let mockDb: SqlDatabase;
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));

beforeEach(async () => {
  mockDb = await createMigratedTestDatabase();
});

/** Checked in at Creek Stand in a club whose plan is on, under the club's `policy`. */
const setup = (policy: LocationPolicy, showExact = false) => harvestSetup({ policy, showExact });

async function show(s: HarvestSetup) {
  await render(
    <HarvestProviders setup={s}>
      <HarvestSheet visible onClose={() => undefined} />
    </HarvestProviders>,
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
});

describe('Log a harvest under Zone only', () => {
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

describe('Log a harvest: who it can be shared with', () => {
  const tabs = () =>
    ['Private', 'Party', 'Club'].filter((name) => screen.queryByRole('tab', { name }) !== null);

  it('offers Party and Club in a club with a party and its plan on', async () => {
    await show(harvestSetup());
    expect(tabs()).toEqual(['Private', 'Party', 'Club']);
  });

  it('offers no Club once the club plan has lapsed', async () => {
    await show(harvestSetup({ plan: false }));
    expect(tabs()).toEqual(['Private', 'Party']);
  });

  it('offers no Party without a party', async () => {
    await show(harvestSetup({ party: false }));
    expect(tabs()).toEqual(['Private', 'Club']);
  });

  it('with neither, only saves it privately and never says it was shared', async () => {
    const s = harvestSetup({ audience: 'party', party: false });
    await show(s);
    expect(tabs()).toEqual([]);
    expect(screen.getByText(SHARE_COPY.noOne)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: /^Deer/ }));
    await fireEvent.press(screen.getByRole('button', { name: /^Save harvest/ }));
    expect(await screen.findByText('Saved on this phone. Only you can see it.')).toBeTruthy();
    expect(s.sent).toHaveLength(0);
    expect((await listHarvests(mockDb))[0]).toMatchObject({ sharedWith: 'none' });
  });
});
