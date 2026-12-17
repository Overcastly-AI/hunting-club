// My harvests: Share on a private harvest offers the same Party / Club choice as Log a harvest,
// the row then says where it actually went, and with no party and no club nothing claims it was
// shared (UAT 2026-12-11). A lapsed club plan still shares over the mesh (never paywalled).
import { AppMessageType } from '@huntclub/mesh';
import { fireEvent, render, screen } from '@testing-library/react-native';

import type { SqlDatabase } from '../../db/types';
import {
  HarvestProviders,
  harvestSetup,
  type HarvestSetup,
} from '../../test-utils/harvestFixtures';
import { clubWrapper, syncedClubPhone } from '../../test-utils/clubFixture';
import { fakeClubApi, fakeSession, memorySecureStorage } from '../../test-utils/fakeClubApi';
import { deviceTimeZoneHooks } from '../../test-utils/fakeClock';
import { createMigratedTestDatabase } from '../../test-utils/nodeSqlite';
import { HarvestList, sharedWithLabel } from '../HarvestList';
import { insertHarvest, listHarvests } from '../harvests';
import { SHARE_FAILED, SHARE_HARVEST } from '../ShareHarvestSheet';

let mockDb: SqlDatabase;
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));

const NOW = Date.parse('2026-11-30T12:52:00Z');

beforeEach(async () => {
  mockDb = await createMigratedTestDatabase();
  await insertHarvest(
    mockDb,
    { species: 'Deer', sex: 'male', sharedWith: 'none', harvestedAt: NOW },
    NOW,
  );
});

async function show(s: HarvestSetup) {
  await render(
    <HarvestProviders setup={s}>
      <HarvestList />
    </HarvestProviders>,
  );
  await screen.findByText(/^Deer/);
}

const shareButton = () => screen.queryByRole('button', { name: SHARE_HARVEST });
const tabs = () => ['Party', 'Club'].filter((name) => screen.queryByRole('tab', { name }) !== null);

/** Opens Share on the row, picks `target`, and shares. */
async function shareWith(target: 'Party' | 'Club') {
  await fireEvent.press(shareButton()!);
  await fireEvent.press(screen.getByRole('tab', { name: target }));
  // The sheet's own Share harvest button is the last one of that name.
  await fireEvent.press(screen.getAllByRole('button', { name: SHARE_HARVEST }).at(-1)!);
}

describe('My harvests: Share', () => {
  it('offers Party and Club, as Log a harvest does, and says it went to the club', async () => {
    const s = harvestSetup();
    await show(s);
    expect(screen.queryByText(/^Shared with/)).toBeNull();
    await fireEvent.press(shareButton()!);
    expect(tabs()).toEqual(['Party', 'Club']);
    await fireEvent.press(screen.getByRole('tab', { name: 'Club' }));
    await fireEvent.press(screen.getAllByRole('button', { name: SHARE_HARVEST }).at(-1)!);
    expect(await screen.findByText(sharedWithLabel('club'))).toBeTruthy();
    expect(screen.queryByText(sharedWithLabel('party'))).toBeNull();
    expect(s.sent.filter((m) => m.type === AppMessageType.HarvestShare)).toHaveLength(1);
    expect((await listHarvests(mockDb))[0]).toMatchObject({ sharedWith: 'club' });
    // Shared: no Share button any more.
    expect(shareButton()).toBeNull();
  });

  it('says party when it went to the party', async () => {
    await show(harvestSetup());
    await shareWith('Party');
    expect(await screen.findByText(sharedWithLabel('party'))).toBeTruthy();
    expect((await listHarvests(mockDb))[0]).toMatchObject({ sharedWith: 'party' });
  });

  it('offers only Club when there is no party', async () => {
    await show(harvestSetup({ party: false }));
    await fireEvent.press(shareButton()!);
    expect(tabs()).toEqual([]);
    expect(screen.getByText('Sends species, sex and where to your club.')).toBeTruthy();
  });

  it('still offers Club when the club plan has lapsed, and shares over the mesh', async () => {
    const s = harvestSetup({ plan: false });
    await show(s);
    await shareWith('Club');
    expect(await screen.findByText(sharedWithLabel('club'))).toBeTruthy();
    expect(s.sent.filter((m) => m.type === AppMessageType.HarvestShare)).toHaveLength(1);
  });

  it('has no Share for a free hunter with no party, so it never claims a share', async () => {
    await show(harvestSetup({ audience: 'party', party: false }));
    expect(shareButton()).toBeNull();
    expect(screen.queryByText(/^Shared with/)).toBeNull();
  });
});

describe('My harvests: Share', () => {
  it('offers Club in a club with no party and a lapsed plan', async () => {
    await show(harvestSetup({ party: false, plan: false }));
    await fireEvent.press(shareButton()!);
    expect(screen.getByText('Sends species, sex and where to your club.')).toBeTruthy();
  });

  it('stays private and says so when the radio did not send it', async () => {
    const s = harvestSetup({ sendStatus: 'failed' });
    await show(s);
    await shareWith('Club');
    expect(await screen.findByText(SHARE_FAILED)).toBeTruthy();
    expect(screen.queryByText(/^Shared with/)).toBeNull();
    expect((await listHarvests(mockDb))[0]).toMatchObject({ sharedWith: 'none' });
  });
});

describe("My harvests: a club harvest's day where the club is", () => {
  // The phone in Berlin, the club in Illinois: 05:30 UTC on 1 December is 23:30 on 30 November
  // at the club and 06:30 on 1 December on the phone.
  deviceTimeZoneHooks('Europe/Berlin');
  const TAKEN = Date.parse('2026-12-01T05:30:00Z');
  const AT_THE_CLUB = 'Nov 30, 11:30 PM';
  const ON_THE_PHONE = 'Dec 1, 6:30 AM';

  /**
   * My harvests on a phone that synced a club in `timeZone` (none: saved before club time zones)
   * and has no signal since: a buck shared with the club, a doe shared with the party.
   */
  async function showClubPhone(timeZone?: string) {
    mockDb = await syncedClubPhone(
      fakeClubApi({ onRoster: true, ...(timeZone ? { timeZone } : {}) }),
      NOW,
    );
    const shared = { species: 'Deer', harvestedAt: TAKEN } as const;
    await insertHarvest(mockDb, { ...shared, sex: 'male', sharedWith: 'club' }, TAKEN);
    await insertHarvest(mockDb, { ...shared, sex: 'female', sharedWith: 'party' }, TAKEN);
    const services = {
      session: fakeSession(true),
      api: fakeClubApi({ onRoster: true, offline: true }),
      secrets: memorySecureStorage(),
    };
    const { wrap } = await clubWrapper(services, () => NOW, mockDb);
    await render(
      wrap(<HarvestProviders setup={harvestSetup()}>{<HarvestList />}</HarvestProviders>),
    );
  }

  /** The row title of the harvest of this sex, once the club's time zone has loaded. */
  const row = (sex: 'Male' | 'Female', when: string) =>
    screen.findByText(`Deer · ${sex} · ${when}`);

  it("tells a harvest shared with the club in the club's zone, a party's in the phone's", async () => {
    await showClubPhone('America/Chicago');
    expect(await row('Male', AT_THE_CLUB)).toBeTruthy();
    expect(await row('Female', ON_THE_PHONE)).toBeTruthy();
  });

  it("keeps the phone's zone for a club synced before club time zones", async () => {
    await showClubPhone();
    expect(await row('Male', ON_THE_PHONE)).toBeTruthy();
  });
});
