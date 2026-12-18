import { LOCATION_POLICIES } from '../../enums';
import {
  STAND_IN_OCCUPIED_ZONE,
  checkInShare,
  harvestShare,
  hereNow,
  huntersNamed,
  yourAudienceSees,
  yourClubSees,
  zoneTakenDetail,
} from '../locationPrivacy';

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

describe('occupied zones under Zone only (owner rule 2026-12-08)', () => {
  it('names one or two hunters, then "and N others"', () => {
    expect(huntersNamed(['Dale B.'])).toBe('Dale B.');
    expect(huntersNamed(['Dale B.', 'Jim'])).toBe('Dale B. and Jim');
    expect(huntersNamed(['Dale B.', 'Jim', 'Sam'])).toBe('Dale B. and 2 others');
  });

  it("says who is here as a taken stand does, and a zone's refusal in the same words", () => {
    expect(hereNow(['Dale B.'])).toBe('Dale B. is here');
    expect(hereNow(['Dale B.', 'Jim', 'Sam'])).toBe('Dale B. and 2 others are here');
    expect(zoneTakenDetail(['Dale B.'])).toMatch(/^Dale B\. is here\./);
  });

  it('never names anyone on a stand in an occupied zone', () => {
    expect(STAND_IN_OCCUPIED_ZONE).toBe('Taken: in an occupied zone');
  });
});
