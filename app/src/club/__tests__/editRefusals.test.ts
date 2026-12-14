// Queued map edits the club API refuses: discarded, never sent again, and said why.
import { ClubApiRequestError } from '@huntclub/shared';

import {
  adminPhone,
  CREEK,
  EDIT_NOW,
  LINE,
  NEW_ID,
  newId,
  NORTH,
  sentEdits,
} from '../../test-utils/clubEdits';
import { CLUB_ID, FIELD_BLIND, fakeClubApi, USER_ID } from '../../test-utils/fakeClubApi';
import {
  isQueued,
  queueZoneDelete,
  queueProperty,
  queueStand,
  queueStandDelete,
  sendQueuedEdits,
} from '../edits';
import { loadOutbox } from '../outbox';
import { dismissRefusedEdit, loadRefusedEdits, NOT_KEPT, refusalNotice } from '../refusals';
import { loadClubStands } from '../store';
import { syncClub } from '../sync';

const STAND_TITLE = 'Stand “Field Blind” not saved';

/** Refusals that discard an edit: what went wrong, the club API's error, and our words for it. */
const REFUSED: [string, ClubApiRequestError, string][] = [
  [
    'no longer an admin',
    new ClubApiRequestError('forbidden', 403),
    'Only club admins can change the stand.',
  ],
  [
    'a stand it will not take',
    // The club API's own words are never shown: ours say what happened and what to do.
    new ClubApiRequestError('invalid', 400, 'Too far from the property line'),
    "The club service didn't accept the stand. Check it and try again.",
  ],
  [
    'a conflict',
    new ClubApiRequestError('conflict', 409),
    'It conflicts with what the club already has.',
  ],
  [
    'a club that lapsed',
    new ClubApiRequestError('club_inactive', 403),
    'Club features are paused until the club renews.',
  ],
  [
    'a stand gone from the club',
    new ClubApiRequestError('not_found', 404),
    'The stand is no longer on the club map.',
  ],
];

describe('edits the club API refuses', () => {
  it.each(REFUSED)(
    '%s: discards it, never sends it again, and says what and why',
    async (_kind, error, why) => {
      const db = await adminPhone();
      const { key } = await queueStand(db, CLUB_ID, { fields: FIELD_BLIND }, EDIT_NOW, newId);
      const api = fakeClubApi({ admin: true });
      api.createStand.mockRejectedValueOnce(error);
      expect(await sendQueuedEdits(db, api, USER_ID, EDIT_NOW + 5)).toEqual(
        sentEdits({ refused: 1 }),
      );
      expect(await isQueued(db, key)).toBe(false);

      const [refusal, ...more] = await loadRefusedEdits(db);
      expect(more).toEqual([]);
      expect(refusal).toMatchObject({
        key,
        clubId: CLUB_ID,
        kind: 'stand',
        deleted: false,
        name: FIELD_BLIND.name,
        code: error.code,
        refusedAt: EDIT_NOW + 5,
      });
      expect(refusalNotice(refusal!)).toEqual({ title: STAND_TITLE, body: `${why} ${NOT_KEPT}` });

      // Not retried: the next sync sends nothing.
      expect(await sendQueuedEdits(db, api, USER_ID, EDIT_NOW + 6)).toEqual(sentEdits());
      expect(api.createStand).toHaveBeenCalledTimes(1);
    },
  );
});

describe('edits the club API refuses', () => {
  it.each([
    ['no signal', new ClubApiRequestError('network', 0)],
    ['an expired sign-in', new ClubApiRequestError('not_authenticated', 401)],
    ['a rate limit', new ClubApiRequestError('internal', 429)],
    ['a server hiccup', new ClubApiRequestError('internal', 500)],
    ['a timeout', new ClubApiRequestError('network', 0, 'the club service did not answer in time')],
    // Answers that are not the club API's own (no error code it knows): never a refusal.
    ['a proxy timeout', new ClubApiRequestError('bad_response', 408)],
    ["a captive portal's sign-in page", new ClubApiRequestError('bad_response', 403)],
    ["a proxy's sign-in", new ClubApiRequestError('bad_response', 407)],
    ['a missing deployment setting', new ClubApiRequestError('not_configured', 503)],
  ])('%s: keeps it waiting, with no note', async (_kind, error) => {
    const db = await adminPhone();
    const { key } = await queueStand(db, CLUB_ID, { fields: FIELD_BLIND }, EDIT_NOW, newId);
    const api = fakeClubApi({ admin: true });
    api.createStand.mockRejectedValueOnce(error);
    expect(await sendQueuedEdits(db, api, USER_ID, EDIT_NOW)).toEqual(sentEdits({ failed: 1 }));
    expect(await isQueued(db, key)).toBe(true);
    expect(await loadRefusedEdits(db)).toEqual([]);
  });
});

describe('edits the club API refuses', () => {
  it('keeps an edit the club map moved under waiting, with no note, and says so', async () => {
    const db = await adminPhone();
    const { key } = await queueStand(db, CLUB_ID, { fields: FIELD_BLIND }, EDIT_NOW, newId);
    const api = fakeClubApi({ admin: true });
    api.createStand.mockRejectedValueOnce(
      new ClubApiRequestError('map_changed', 409, 'the club map changed meanwhile; try again'),
    );
    expect(await sendQueuedEdits(db, api, USER_ID, EDIT_NOW)).toMatchObject({
      failed: 1,
      mapChanged: 1,
      harvests: 0,
      refused: 0,
    });
    expect(await isQueued(db, key)).toBe(true);
    expect(await loadRefusedEdits(db)).toEqual([]);
    // Sent again, it goes.
    expect(await sendQueuedEdits(db, api, USER_ID, EDIT_NOW + 1)).toMatchObject({
      failed: 0,
      refused: 0,
    });
    expect(await isQueued(db, key)).toBe(false);
  });

  it('drops a stand delete the club API refuses, names it, and the next download brings it back', async () => {
    const db = await adminPhone();
    const key = await queueStandDelete(db, CLUB_ID, CREEK.id, EDIT_NOW);
    const member = fakeClubApi({ onRoster: true });
    expect(await sendQueuedEdits(db, member, USER_ID, EDIT_NOW + 1)).toEqual(
      sentEdits({ refused: 1 }),
    );
    expect(await isQueued(db, key)).toBe(false);
    expect((await loadRefusedEdits(db)).map(refusalNotice)).toEqual([
      {
        title: 'Stand “Creek Stand” not deleted',
        body: `Only club admins can change the stand. ${NOT_KEPT}`,
      },
    ]);
    // The next download shows the club as it is: the stand is back.
    await syncClub(db, member, CLUB_ID, EDIT_NOW + 2);
    expect((await loadClubStands(db, CLUB_ID)).map((s) => s.name)).toContain('Creek Stand');
  });
});

describe('edits the club API refuses', () => {
  it('names a refused property, and a zone delete as not deleted', async () => {
    const db = await adminPhone(fakeClubApi({ admin: true, zones: [NORTH] }));
    await queueProperty(db, CLUB_ID, { fields: { name: 'Home Farm', boundary: LINE } }, EDIT_NOW);
    await queueZoneDelete(db, CLUB_ID, NORTH.id, EDIT_NOW + 1);
    const member = fakeClubApi({ zones: [NORTH] });
    expect(await sendQueuedEdits(db, member, USER_ID, EDIT_NOW + 2)).toEqual(
      sentEdits({ refused: 2 }),
    );
    expect((await loadRefusedEdits(db)).map(refusalNotice)).toEqual([
      {
        title: 'Property “Home Farm” not saved',
        body: `Only club admins can change the property. ${NOT_KEPT}`,
      },
      {
        title: 'Zone “North 40” not deleted',
        body: `Only club admins can change the zone. ${NOT_KEPT}`,
      },
    ]);
  });
});

describe('edits the club API refuses', () => {
  it('sends a newer edit made while the refused one was on the way, with no note', async () => {
    const db = await adminPhone();
    await queueStand(db, CLUB_ID, { fields: FIELD_BLIND }, EDIT_NOW, newId);
    const api = fakeClubApi({ admin: true });
    api.createStand.mockImplementationOnce(async () => {
      await queueStand(
        db,
        CLUB_ID,
        { standId: NEW_ID, fields: { ...FIELD_BLIND, lat: 40.002 } },
        EDIT_NOW,
      );
      throw new ClubApiRequestError('invalid', 400, 'Too far from the property line');
    });
    expect(await sendQueuedEdits(db, api, USER_ID, EDIT_NOW)).toEqual(sentEdits({ refused: 1 }));
    expect(await loadRefusedEdits(db)).toEqual([]);
    await sendQueuedEdits(db, api, USER_ID, EDIT_NOW + 1);
    expect(api.createStand).toHaveBeenLastCalledWith(
      CLUB_ID,
      expect.objectContaining({ lat: 40.002 }),
    );
    expect(await loadOutbox(db, ['stand'])).toEqual([]);
  });

  it('keeps the note until it is dismissed', async () => {
    const api = fakeClubApi({ admin: true });
    const db = await adminPhone(api);
    const { key } = await queueProperty(
      db,
      CLUB_ID,
      { fields: { name: 'Home Farm', boundary: LINE } },
      EDIT_NOW,
    );
    await sendQueuedEdits(db, fakeClubApi(), USER_ID, EDIT_NOW);
    expect(await loadRefusedEdits(db)).toHaveLength(1);
    // A later sync (the club as it is) leaves it for the hunter to read.
    await syncClub(db, api, CLUB_ID, EDIT_NOW + 1);
    expect(await loadRefusedEdits(db)).toHaveLength(1);
    await dismissRefusedEdit(db, key);
    expect(await loadRefusedEdits(db)).toEqual([]);
  });
});
