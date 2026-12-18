// What the radio and the paid features get from the club layer, by account and by club.
import { CLUB_SWITCHER } from '@huntclub/shared';
import { seededRandom } from '@huntclub/mesh/testing';
import { Fragment } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import {
  CLUB_ID,
  fakeClubApi,
  fakeSession,
  memorySecureStorage,
  OTHER_USER_ID,
  USER_ID,
} from '../../test-utils/fakeClubApi';
import { NOW, clubScreen } from '../../test-utils/clubScreens';
import { clubJoinUrl } from '../../test-utils/joinLinks';
import { Text } from 'react-native';

import { ClubSection } from '../ClubSection';
import { useClub } from '../ClubProvider';
import { useClubEntitlement } from '../entitlement';
import { clubCopy } from '../copy';
import { editCopy } from '../edit/copy';
import { saveRadioClubId } from '../store';
import { joinClubFromLink, syncClub } from '../sync';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() } }));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: jest.fn() }));

type Join = Parameters<typeof joinClubFromLink>;
/** Max joins the club of `url` on this phone (its key saved in `secrets`), at NOW. */
const joinAsMax = (db: Join[0], secrets: Join[1], url: string) =>
  joinClubFromLink(db, secrets, { url, profile: { displayName: 'Max', initials: 'MX' }, now: NOW });

/** What the radio and the paid features get from the club layer, as text. */
function RadioProbe() {
  const { radioClub, hiddenClubChannels } = useClub();
  const paid = useClubEntitlement();
  return (
    <Text>
      {`radio:${radioClub?.clubId ?? 'none'} key:${radioClub?.channelSet ? 'yes' : 'no'} hidden:${hiddenClubChannels.length} paid:${paid ? 'yes' : 'no'}`}
    </Text>
  );
}

it("the radio's club channel and paid features follow the signed-in account", async () => {
  const secrets = memorySecureStorage();
  const session = fakeSession(true, OTHER_USER_ID);
  // No signal: what shows is only what this phone has saved.
  const { db, wrap } = await clubScreen({ session, api: fakeClubApi({ offline: true }), secrets });
  // Account A (USER_ID) joined Oak Ridge (its key in the keystore) and synced paid features.
  await joinAsMax(db, secrets, clubJoinUrl());
  await syncClub(db, fakeClubApi({ featuresUntil: '2027-09-01T00:00:00.000Z' }), CLUB_ID, NOW);

  // B is signed in and has no club: no club on the radio, A's key only as hidden, no paid features.
  const view = await render(wrap(<RadioProbe />));
  expect(await screen.findByText('radio:none key:no hidden:1 paid:no')).toBeTruthy();

  // A comes back: its club, key and features again.
  session.user = async () => ({ userId: USER_ID });
  await view.rerender(<Fragment key="a">{wrap(<RadioProbe />)}</Fragment>);
  expect(await screen.findByText(`radio:${CLUB_ID} key:yes hidden:0 paid:yes`)).toBeTruthy();
});

it("paid features follow the radio's club, never another club's plan (audit: firstPaid)", async () => {
  const secrets = memorySecureStorage();
  const { db, wrap } = await clubScreen({
    session: fakeSession(true),
    api: fakeClubApi({ offline: true }),
    secrets,
  });
  // Oak Ridge is paid; a second club, unpaid (never synced), is joined last, so the radio hunts
  // with it.
  await joinAsMax(db, secrets, clubJoinUrl());
  await syncClub(db, fakeClubApi({ featuresUntil: '2027-09-01T00:00:00.000Z' }), CLUB_ID, NOW);
  const unpaid = '7d2c9a10-0000-4000-8000-00000000000f';
  const key = Buffer.from(seededRandom(9)(32)).toString('base64');
  await joinAsMax(db, secrets, clubJoinUrl(unpaid, undefined, 'Pine Hollow', key));

  const view = await render(wrap(<RadioProbe />));
  expect(await screen.findByText(`radio:${unpaid} key:yes hidden:0 paid:no`)).toBeTruthy();

  // Oak Ridge back on the radio: its plan again.
  await saveRadioClubId(db, CLUB_ID);
  await view.rerender(<Fragment key="oak">{wrap(<RadioProbe />)}</Fragment>);
  expect(await screen.findByText(`radio:${CLUB_ID} key:yes hidden:0 paid:yes`)).toBeTruthy();
});

it('with no club on the phone, the radio has no club and nothing hidden', async () => {
  const { wrap } = await clubScreen({
    session: fakeSession(true),
    api: fakeClubApi(),
    secrets: memorySecureStorage(),
  });
  await render(wrap(<RadioProbe />));
  expect(await screen.findByText('radio:none key:no hidden:0 paid:no')).toBeTruthy();
});

describe('signed in on a phone the club was never scanned on (owner bug 2026-12-05)', () => {
  const PAID = '2027-02-01T00:00:00.000Z';
  /** Signed in with nothing saved on this phone, then the Club tab and the radio probe. */
  async function openSignedIn(api: ReturnType<typeof fakeClubApi>) {
    const { wrap } = await clubScreen({
      session: fakeSession(true),
      api,
      secrets: memorySecureStorage(),
    });
    await render(
      wrap(
        <>
          <ClubSection now={() => NOW} />
          <RadioProbe />
        </>,
      ),
    );
  }

  it("brings the admin's club: its name, role, features, Edit club map and the radio key", async () => {
    await openSignedIn(fakeClubApi({ onRoster: true, admin: true, featuresUntil: PAID }));
    expect(await screen.findByRole('header', { name: 'Oak Ridge' })).toBeTruthy();
    expect(screen.getByText(clubCopy.section.role.admin)).toBeTruthy();
    expect(screen.getByText(clubCopy.section.featuresOpen)).toBeTruthy();
    expect(screen.getByText(editCopy.entry)).toBeTruthy();
    expect(screen.getByText(`radio:${CLUB_ID} key:yes hidden:0 paid:yes`)).toBeTruthy();
  });

  it('brings a member their club without Edit club map', async () => {
    await openSignedIn(fakeClubApi({ onRoster: true, featuresUntil: PAID }));
    expect(await screen.findByRole('header', { name: 'Oak Ridge' })).toBeTruthy();
    expect(screen.getByText(clubCopy.section.role.member)).toBeTruthy();
    expect(screen.queryByText(editCopy.entry)).toBeNull();
  });

  it('offline, shows the same as before (no club yet) and Update club info tries again', async () => {
    const options = { onRoster: true, admin: true, featuresUntil: PAID, offline: true };
    const api = fakeClubApi(options);
    await openSignedIn(api);
    await waitFor(() => expect(api.listMyClubs).toHaveBeenCalled());
    expect(screen.getByText(clubCopy.section.none)).toBeTruthy();
    expect(screen.queryByText(clubCopy.section.syncFailed)).toBeNull();
    expect(screen.getByText('radio:none key:no hidden:0 paid:no')).toBeTruthy();
    // Back in signal: the row is there with no club on the phone, and brings the club.
    options.offline = false;
    await fireEvent.press(screen.getByRole('button', { name: clubCopy.section.sync }));
    expect(await screen.findByRole('header', { name: 'Oak Ridge' })).toBeTruthy();
    expect(screen.getByText(editCopy.entry)).toBeTruthy();
  });
});

describe('two clubs with the same name (audit R8)', () => {
  const NAME = 'UAT Test Club';
  const CLUB_A = '04f40d22-0000-4000-8000-000000000009';
  const CLUB_B = '045585cf-0000-4000-8000-000000000012';

  it('says which club the radio hunts with, and switches by id', async () => {
    const secrets = memorySecureStorage();
    const { db, wrap } = await clubScreen({ session: fakeSession(false), api: undefined, secrets });
    await joinAsMax(db, secrets, clubJoinUrl(CLUB_A, undefined, NAME));
    await joinAsMax(db, secrets, clubJoinUrl(CLUB_B, undefined, NAME));
    function RadioClubId() {
      return <Text testID="radioClub">{useClub().radioClub?.clubId}</Text>;
    }
    const radioClubId = () => screen.getByTestId('radioClub').props.children as string;
    await render(
      wrap(
        <>
          <ClubSection now={() => NOW} />
          <RadioClubId />
        </>,
      ),
    );

    // Joined last: B, shown. Alike in the switcher, picked by id; showing A changes no channel.
    expect(await screen.findByText(clubCopy.section.onRadio)).toBeTruthy();
    expect(screen.getAllByText(NAME)).toHaveLength(3);
    expect(radioClubId()).toBe(CLUB_B);
    expect(screen.queryByText(clubCopy.section.clubCodeNeeded)).toBeNull();

    await fireEvent.press(screen.getByLabelText(`${CLUB_SWITCHER.label}: ${NAME}`));
    expect(await screen.findByText(clubCopy.section.useOnRadio)).toBeTruthy();
    expect(radioClubId()).toBe(CLUB_B);
    await fireEvent.press(screen.getByText(clubCopy.section.useOnRadio));
    await waitFor(() => expect(radioClubId()).toBe(CLUB_A));
    expect(await screen.findByText(clubCopy.section.onRadio)).toBeTruthy();
  });

  it('shows no radio rows with one club, but says when its Club QR code is still needed', async () => {
    const secrets = memorySecureStorage();
    const { db, wrap } = await clubScreen({ session: fakeSession(false), api: undefined, secrets });
    // Saved on this phone without its Club QR code (another phone's keystore).
    await joinAsMax(db, memorySecureStorage(), clubJoinUrl(CLUB_A));
    await render(wrap(<ClubSection now={() => NOW} />));

    expect(await screen.findByText(clubCopy.section.clubCodeNeeded)).toBeTruthy();
    expect(screen.queryByText(clubCopy.section.onRadio)).toBeNull();
    expect(screen.queryByText(clubCopy.section.useOnRadio)).toBeNull();
  });
});
