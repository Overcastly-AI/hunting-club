import { LOCATION_POLICIES } from '../enums';
import { checkInShare, harvestShare, yourAudienceSees, yourClubSees } from '../locationPrivacy';

describe('harvestShare (docs/SPEC.md "Location privacy")', () => {
  it('sends the spot under Exact, whatever the hunter chose', () => {
    for (const showExact of [false, true])
      for (const addExactSpot of [false, true])
        expect(harvestShare('exact', showExact, addExactSpot)).toBe('exact');
  });

  it('sends the zone by default under Zone only', () => {
    expect(harvestShare('zone', false, false)).toBe('zone');
  });

  it('sends the spot under Zone only when the hunter taps Add exact spot for this share', () => {
    expect(harvestShare('zone', false, true)).toBe('exact');
  });

  it('sends the spot with Show my exact location on, as a check-in does', () => {
    expect(harvestShare('zone', true, false)).toBe('exact');
    for (const policy of LOCATION_POLICIES)
      for (const showExact of [false, true])
        expect(harvestShare(policy, showExact, false)).toBe(checkInShare(policy, showExact));
  });
});

describe('what the party or club sees', () => {
  it('names who sees it, and the map sheet says it for the club', () => {
    expect(yourAudienceSees('party', 'Zone 3')).toBe('Your party sees: Zone 3');
    expect(yourClubSees('On the property')).toBe(yourAudienceSees('club', 'On the property'));
    expect(yourClubSees('Zone 3')).toBe('Your club sees: Zone 3');
  });
});
