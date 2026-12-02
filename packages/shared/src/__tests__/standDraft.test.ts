// A stand as an admin places it, shared by the web admin and the app.
import { ClubApiRequestError } from '../apiClient';
import {
  checkStand,
  isPlaced,
  newStand,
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
    expect(saveError(new ClubApiRequestError('invalid', 400, 'Too small'), 'area')).toBe(
      'Too small',
    );
    expect(saveError(new ClubApiRequestError('network', 0), 'stand')).toMatch(/No connection/);
    expect(saveError(new Error('x'), 'property line')).toBe(
      'Could not save the property line. Try again.',
    );
  });
});
