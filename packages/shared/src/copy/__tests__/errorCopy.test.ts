// The one error message shape (errorCopy.ts): what happened, then what to do, never the club
// service's own words.
import { ACCOUNT_DELETION } from '../../accountDeletion';
import {
  ClubApiRequestError,
  isNetworkError,
  loadFailedMessage,
  requestFailedMessage,
} from '../../api/apiClient';
import { DELETE_CLUB, LEAVE_CLUB } from '../../club/clubLeaving';
import { CLUB_SETTINGS } from '../../club/clubSettings';
import { CREATE_CLUB } from '../../club/clubSwitcher';
import { errorText, NO_CONNECTION, TRY_AGAIN } from '../errorCopy';
import { MEMBER_ACTIONS } from '../../club/memberActions';
import { SITE_FORM_COPY } from '../../site/siteForms';

/** Two sentences or more, the last one saying what to do. */
const SHAPE = /^\S.*[.!?] \S.*[.!?]$/;

const SERVER_WORDS = 'ddb ConditionalCheckFailed: item 7f3a';
const refused = (code: ClubApiRequestError['code'], status: number) =>
  new ClubApiRequestError(code, status, SERVER_WORDS);

describe('errorText', () => {
  it('says what happened, then what to do (Try again unless told)', () => {
    expect(errorText('Could not save the stand.')).toBe(`Could not save the stand. ${TRY_AGAIN}`);
    expect(errorText('No connection.', 'Reconnect.')).toBe('No connection. Reconnect.');
    expect(NO_CONNECTION).toMatch(SHAPE);
  });

  it.each([
    ['Delete account', ACCOUNT_DELETION.failed],
    ['Leave club', LEAVE_CLUB.failed],
    ['Delete club', DELETE_CLUB.failed],
    ['Create club', CREATE_CLUB.failed],
    ['Club details', CLUB_SETTINGS.details.failed],
    ['Location sharing', CLUB_SETTINGS.locationSharing.failed],
    ['A member change', MEMBER_ACTIONS.failed],
    ['A site form', SITE_FORM_COPY.failed],
  ])('%s: the copy module says it in the shape', (_what, words) => {
    expect(words).toMatch(SHAPE);
  });
});

describe('requestFailedMessage', () => {
  it('says no connection when the club service could not be reached', () => {
    const offline = new ClubApiRequestError('network', 0, 'no connection to the club service');
    expect(isNetworkError(offline)).toBe(true);
    expect(requestFailedMessage(MEMBER_ACTIONS.failed, offline)).toBe(NO_CONNECTION);
  });

  it("says the copy module's words otherwise, never the club service's own", () => {
    for (const error of [refused('invalid', 400), refused('forbidden', 403), new Error('boom')]) {
      expect(isNetworkError(error)).toBe(false);
      const words = requestFailedMessage(MEMBER_ACTIONS.failed, error);
      expect(words).toBe(MEMBER_ACTIONS.failed);
      expect(words).not.toContain(SERVER_WORDS);
    }
  });
});

describe('loadFailedMessage', () => {
  it.each([
    ['offline', new ClubApiRequestError('network', 0)],
    ['a server fault', refused('internal', 500)],
    ['a refusal', refused('forbidden', 403)],
    ['anything else', new Error(SERVER_WORDS)],
  ])('says it in the shape, %s', (_what, error) => {
    const words = loadFailedMessage('the roster', error);
    expect(words).toMatch(SHAPE);
    expect(words).toContain('the roster');
    expect(words).not.toContain(SERVER_WORDS);
  });
});
