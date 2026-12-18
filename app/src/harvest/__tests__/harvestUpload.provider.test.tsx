// Share → Club in the app also sends the harvest to the club API for a signed-in member of a club
// whose plan is on (UI Director H03), at log time and from My harvests; each row says where its
// upload is. A free hunter (signed out) and a party share never call the club API.
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { loadOutbox } from '../../club/outbox';
import { joinClubFromLink, syncClub } from '../../club/sync';
import type { SqlDatabase } from '../../db/types';
import { clubWrapper } from '../../test-utils/clubFixture';
import {
  CLUB_ID,
  fakeClubApi,
  fakeSession,
  memorySecureStorage,
} from '../../test-utils/fakeClubApi';
import { clubJoinUrl } from '../../test-utils/joinLinks';
import { HarvestProviders, harvestSetup } from '../../test-utils/harvestFixtures';
import { insertHarvest, markClubUpload } from '../harvests';
import { CLUB_UPLOAD_LABELS, HarvestList, sharedWithLabel } from '../HarvestList';
import { LOG_A_HARVEST } from '../LogHarvestRow';
import { SHARE_HARVEST } from '../ShareHarvestSheet';
import { harvestsChanged } from '../useHarvests';
import { SAVE_COPY } from '../useSaveHarvest';

let mockDb: SqlDatabase;
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));

const PAID = { featuresUntil: '2099-01-01T00:00:00.000Z' };

/** My harvests on a phone that joined the club (its plan on), signed in or not. */
async function myHarvests({
  signedIn = true,
  offline = false,
  sendStatus = 'sent',
}: { signedIn?: boolean; offline?: boolean; sendStatus?: 'sent' | 'failed' } = {}) {
  const api = fakeClubApi({ onRoster: true, offline, ...PAID });
  const { db, wrap } = await clubWrapper({
    session: fakeSession(signedIn),
    api,
    secrets: memorySecureStorage(),
  });
  mockDb = db;
  const me = { displayName: 'Max', initials: 'MX' };
  await joinClubFromLink(db, memorySecureStorage(), {
    url: clubJoinUrl(),
    profile: me,
    now: Date.now(),
  });
  await syncClub(db, fakeClubApi({ onRoster: true, ...PAID }), CLUB_ID, Date.now());
  const setup = harvestSetup({ sendStatus });
  await render(
    wrap(
      <HarvestProviders setup={setup}>
        <HarvestList />
      </HarvestProviders>,
    ),
  );
  return { api, db };
}

/** Logs a deer from Log a harvest, shared with `target` ("Club" or "Party"). */
async function logDeer(target: 'Club' | 'Party', said = SAVE_COPY.shared(audienceOf(target))) {
  await fireEvent.press(await screen.findByRole('button', { name: new RegExp(LOG_A_HARVEST) }));
  await fireEvent.press(screen.getByRole('button', { name: /^Deer/ }));
  await fireEvent.press(screen.getByRole('tab', { name: new RegExp(`^${target}`) }));
  await fireEvent.press(screen.getByRole('button', { name: /^Save harvest/ }));
  await screen.findByText(said);
}

const audienceOf = (target: 'Club' | 'Party') => (target === 'Club' ? 'club' : 'party');

it('uploads a harvest shared with the club at log time; its row says so once the club has it', async () => {
  const { api, db } = await myHarvests();
  await logDeer('Club');
  await waitFor(() => expect(api.createHarvest).toHaveBeenCalledTimes(1));
  expect(api.createHarvest.mock.calls[0]![1]).toMatchObject({ species: 'Deer', shared: true });
  expect(await screen.findByText(CLUB_UPLOAD_LABELS.uploaded)).toBeTruthy();
  expect(await loadOutbox(db, ['harvest'])).toEqual([]);
});

it('queues the club’s copy even when the radio did not send it, and says so', async () => {
  const { api } = await myHarvests({ sendStatus: 'failed' });
  await logDeer('Club', SAVE_COPY.clubOnline);
  await waitFor(() => expect(api.createHarvest).toHaveBeenCalledTimes(1));
  expect(await screen.findByText(CLUB_UPLOAD_LABELS.uploaded)).toBeTruthy();
});

it('keeps it waiting for signal with no connection', async () => {
  const { db } = await myHarvests({ offline: true });
  await logDeer('Club');
  expect(await screen.findByText(CLUB_UPLOAD_LABELS.queued)).toBeTruthy();
  expect(await loadOutbox(db, ['harvest'])).toHaveLength(1);
});

it('uploads a private harvest shared with the club later from My harvests', async () => {
  const { api, db } = await myHarvests();
  await insertHarvest(
    db,
    { species: 'Turkey', sex: 'male', sharedWith: 'none', harvestedAt: 1 },
    1,
  );
  await act(async () => harvestsChanged());
  const shareButtons = await screen.findAllByRole('button', { name: SHARE_HARVEST });
  expect(shareButtons.length).toBeGreaterThan(0);
  await fireEvent.press(shareButtons[shareButtons.length - 1]!);
  // The sheet's own Share harvest button comes after the rows'.
  await fireEvent.press(await screen.findByRole('tab', { name: /^Club/ }));
  const sheetButtons = screen.getAllByRole('button', { name: SHARE_HARVEST });
  await fireEvent.press(sheetButtons[sheetButtons.length - 1]!);
  await waitFor(() => expect(api.createHarvest).toHaveBeenCalledTimes(1));
  expect(api.createHarvest.mock.calls[0]![1]).toMatchObject({ species: 'Turkey' });
  expect(await screen.findByText(CLUB_UPLOAD_LABELS.uploaded)).toBeTruthy();
});

it('never calls the club API for a party share', async () => {
  const { api, db } = await myHarvests();
  await logDeer('Party');
  expect(await screen.findByText(sharedWithLabel('party'))).toBeTruthy();
  expect(api.createHarvest).not.toHaveBeenCalled();
  expect(await loadOutbox(db, ['harvest'])).toEqual([]);
});

it('never calls the club API for a free hunter (signed out), even sharing with the club', async () => {
  const { api, db } = await myHarvests({ signedIn: false });
  await logDeer('Club');
  expect(await screen.findByText(sharedWithLabel('club'))).toBeTruthy();
  expect(api.createHarvest).not.toHaveBeenCalled();
  expect(api.listMyClubs).not.toHaveBeenCalled();
  expect(await loadOutbox(db, ['harvest'])).toEqual([]);
});

it('says on the row when the club refused the upload', async () => {
  const { db } = await myHarvests();
  await logDeer('Party');
  const id = (await db.getFirstAsync<{ id: string }>('SELECT id FROM harvests'))!.id;
  await markClubUpload(db, id, 'refused');
  await act(async () => harvestsChanged());
  expect(await screen.findByText(CLUB_UPLOAD_LABELS.refused)).toBeTruthy();
});
