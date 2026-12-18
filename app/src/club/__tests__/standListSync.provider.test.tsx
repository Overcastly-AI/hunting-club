// Stand list freshness (field audit S1): an admin's map edit that reaches the club is said over the
// radio; another phone that hears it syncs, or, with no signal, says its club map is behind. The
// app coming back on screen syncs too, at most every CLUB_SYNC_ON_RETURN_GAP_MS, and never calls
// the backend for someone who isn't signed in.
import type { StandListWatch } from '@huntclub/core';
import { Emitter } from '@huntclub/mesh';
import { ClubApiRequestError } from '@huntclub/shared';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Text } from 'react-native';

import { clubWrapper } from '../../test-utils/clubFixture';
import { fakeAway } from '../../test-utils/fakeAway';
import {
  CLUB_ID,
  FIELD_BLIND,
  fakeClubApi,
  fakeSession,
  memorySecureStorage,
} from '../../test-utils/fakeClubApi';
import { clubJoinUrl } from '../../test-utils/joinLinks';
import { CLUB_SYNC_ON_RETURN_GAP_MS, useClub, useClubMapBehind } from '../ClubProvider';
import { clubCopy } from '../copy';
import { StandListRadioContext, StandListSync } from '../StandListSync';
import { joinClubFromLink, syncClub } from '../sync';

jest.mock('expo-sqlite', () => ({ useSQLiteContext: jest.fn() }));

const NOW = Date.parse('2026-12-06T12:00:00Z');
const BEHIND = clubCopy.section.mapBehind;
const SAVE = 'Save a stand';
const UPDATE = 'Update club info';

/** The radio's watch (core StandListWatch), with a way to hear another phone's version. */
class FakeWatch extends Emitter<{ newer: { version: number; sender: number } }> {
  announce = jest.fn();
  setSyncedAt = jest.fn();
  hear() {
    this.emit('newer', { version: 1, sender: 0x1234 });
  }
}

/** Whether the map is behind; a stand saved as the admin's editor does; a sync as the Club tab's. */
function Probe() {
  const { saveStand, sync } = useClub();
  return (
    <>
      <Text>{useClubMapBehind() ? BEHIND : 'up to date'}</Text>
      <Text onPress={() => void saveStand(CLUB_ID, { fields: FIELD_BLIND })}>{SAVE}</Text>
      <Text onPress={() => void sync()}>{UPDATE}</Text>
    </>
  );
}

/** A phone that synced the club once, linked to a radio, the app on screen. */
async function phone({ admin = false, signedIn = true } = {}) {
  const api = fakeClubApi({ admin, onRoster: true });
  const away = fakeAway();
  let time = NOW;
  const { db, wrap } = await clubWrapper(
    { session: fakeSession(signedIn), api, secrets: memorySecureStorage(), away },
    () => time,
  );
  const me = { displayName: 'Max', initials: 'MX' };
  await joinClubFromLink(db, memorySecureStorage(), { url: clubJoinUrl(), profile: me, now: NOW });
  await syncClub(db, api, CLUB_ID, NOW);
  const watch = new FakeWatch();
  await render(
    wrap(
      <StandListRadioContext.Provider value={watch as unknown as StandListWatch}>
        <StandListSync />
        <Probe />
      </StandListRadioContext.Provider>,
    ),
  );
  await screen.findByText('up to date');
  await act(async () => undefined); // the first sync, at launch
  api.listMyClubs.mockClear();
  return { api, away, watch, advance: (ms: number) => (time += ms) };
}

const noSignal = () => new ClubApiRequestError('network', 0);

it('says an admin’s map edit over the radio once it reaches the club, once', async () => {
  const { watch, advance } = await phone({ admin: true });
  advance(1000);
  await fireEvent.press(screen.getByText(SAVE));
  await waitFor(() => expect(watch.announce).toHaveBeenCalledTimes(1));
  expect(watch.announce).toHaveBeenCalledWith(NOW + 1000, 'exact');
  await act(async () => undefined);
  expect(watch.announce).toHaveBeenCalledTimes(1);
});

it('says nothing for an edit still waiting for signal', async () => {
  const { api, watch } = await phone({ admin: true });
  api.createStand.mockRejectedValueOnce(noSignal());
  await fireEvent.press(screen.getByText(SAVE));
  await act(async () => undefined);
  expect(watch.announce).not.toHaveBeenCalled();
});

it('tells the radio how new its list is (its last sync)', async () => {
  const { watch } = await phone();
  expect(watch.setSyncedAt).toHaveBeenLastCalledWith(NOW);
});

it('syncs when the radio hears the club map changed', async () => {
  const { api, watch } = await phone();
  await act(async () => watch.hear());
  await waitFor(() => expect(api.listMyClubs).toHaveBeenCalled());
  expect(screen.getByText('up to date')).toBeTruthy();
});

it('with no signal, says the club map is behind until a sync gets it', async () => {
  const { api, watch } = await phone();
  api.listMyClubs.mockRejectedValueOnce(noSignal());
  await act(async () => watch.hear());
  expect(await screen.findByText(BEHIND)).toBeTruthy();

  // Signal back: the next sync (Update club info) brings the club's map.
  await fireEvent.press(screen.getByText(UPDATE));
  expect(await screen.findByText('up to date')).toBeTruthy();
});

it('says the map is behind for a member who isn’t signed in, and never calls the backend', async () => {
  const { api, watch } = await phone({ signedIn: false });
  await act(async () => watch.hear());
  expect(await screen.findByText(BEHIND)).toBeTruthy();
  expect(api.listMyClubs).not.toHaveBeenCalled();
});

it('syncs on coming back to the app, at most every few minutes', async () => {
  const { api, away, advance } = await phone();
  const comeBack = async () => {
    await act(async () => away.set(true));
    await act(async () => away.set(false));
  };
  const syncs = () => api.listMyClubs.mock.calls.length;
  advance(CLUB_SYNC_ON_RETURN_GAP_MS);
  await comeBack();
  await waitFor(() => expect(syncs()).toBeGreaterThan(0));
  const once = syncs();

  advance(CLUB_SYNC_ON_RETURN_GAP_MS - 1);
  await comeBack();
  expect(syncs()).toBe(once);

  advance(1);
  await comeBack();
  await waitFor(() => expect(syncs()).toBeGreaterThan(once));
});

it('never calls the backend on coming back for someone not signed in', async () => {
  const { api, away, advance } = await phone({ signedIn: false });
  advance(CLUB_SYNC_ON_RETURN_GAP_MS);
  await act(async () => away.set(true));
  await act(async () => away.set(false));
  expect(api.listMyClubs).not.toHaveBeenCalled();
});
