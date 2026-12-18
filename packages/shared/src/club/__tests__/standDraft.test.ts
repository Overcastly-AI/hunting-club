// A stand as an admin places it, shared by the web admin and the app.
import { ClubApiRequestError } from '../../api/apiClient';
import { TEXT_PROBLEMS } from '../../fields';
import { NOT_ONE_LINE_NAMES } from '../../testing';
import {
  checkStand,
  isPlaced,
  isStandNameProblem,
  newStand,
  refusalWords,
  saveError,
  STAND_PROBLEMS,
  standDraft,
  standDraftName,
  standEditTitle,
} from '../standDraft';

describe('a stand draft', () => {
  it('needs a place, then a name, before the shared schema passes it', () => {
    const draft = newStand();
    expect(isPlaced(draft)).toBe(false);
    expect(checkStand(draft)).toBe(STAND_PROBLEMS.place);
    const placed = { ...draft, lat: 40, lon: -90 };
    expect(checkStand(placed)).toBe(STAND_PROBLEMS.name);
    expect(checkStand({ ...placed, name: 'x'.repeat(61) })).toBe(STAND_PROBLEMS.name);
    expect(isStandNameProblem(checkStand(placed))).toBe(true);
    for (const name of NOT_ONE_LINE_NAMES) {
      const checked = checkStand({ ...placed, name });
      expect(checked).toBe(TEXT_PROBLEMS.singleLine);
      expect(isStandNameProblem(checked)).toBe(true);
    }
    expect(isStandNameProblem(STAND_PROBLEMS.place)).toBe(false);
    expect(checkStand({ ...placed, name: '  Creek Stand ' })).toMatchObject({
      name: 'Creek Stand',
      type: 'tree_stand',
      lat: 40,
      lon: -90,
    });
    expect(checkStand({ ...placed, name: 'Creek', lat: 91 })).toBe(STAND_PROBLEMS.place);
  });

  it('starts from a saved stand, and names the pill and the marker', () => {
    const draft = standDraft({ id: 's1', name: 'Creek', type: 'ladder', lat: 40, lon: -90 });
    expect(standEditTitle(draft)).toBe('Moving the stand');
    expect(standEditTitle(newStand())).toBe('Placing a stand');
    expect(standDraftName(draft)).toBe('Creek');
    expect(standDraftName(newStand())).toBe('New stand');
  });
});

describe('save errors', () => {
  it("puts the club API's refusals in plain words", () => {
    expect(saveError(new ClubApiRequestError('forbidden', 403), 'stand')).toBe(
      'Only club admins can change the stand.',
    );
    // Never the club service's own words (its message is for logs): what happened, what to do.
    expect(saveError(new ClubApiRequestError('invalid', 400, 'Too small'), 'zone')).toBe(
      "The club service didn't accept the zone. Check it and try again.",
    );
    expect(saveError(new ClubApiRequestError('network', 0), 'stand')).toMatch(/No connection/);
    expect(saveError(new Error('x'), 'property line')).toBe(
      'Could not save the property line. Try again.',
    );
  });

  it('says why for a paused club, a place gone from the club and a conflict', () => {
    expect(saveError(new ClubApiRequestError('club_inactive', 403), 'stand')).toBe(
      'Club features are paused until the club renews.',
    );
    expect(saveError(new ClubApiRequestError('not_found', 404), 'zone')).toBe(
      'The zone is no longer on the club map.',
    );
    expect(saveError(new ClubApiRequestError('conflict', 409), 'stand')).toBe(
      'It conflicts with what the club already has.',
    );
  });

  it('words a stored refusal (its code) as it words the error', () => {
    expect(refusalWords({ code: 'forbidden' }, 'property line')).toBe(
      saveError(new ClubApiRequestError('forbidden', 403), 'property line'),
    );
    expect(refusalWords({ code: 'invalid' }, 'zone')).toBe(
      saveError(new ClubApiRequestError('invalid', 400, 'Too small'), 'zone'),
    );
  });

  it("words a refusal of the hunter's own change (their name) by their membership", () => {
    const own = (code: ClubApiRequestError['code']) => refusalWords({ code }, 'name', true);
    expect(own('forbidden')).toBe('Your club membership is not active.');
    expect(own('not_found')).toBe('Your club membership is not active.');
    expect(own('club_inactive')).toBe(refusalWords({ code: 'club_inactive' }, 'name'));
    expect(own('conflict')).toBe('It conflicts with what the club already has.');
  });
});
