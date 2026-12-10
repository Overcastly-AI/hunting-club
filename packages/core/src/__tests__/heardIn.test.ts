import { NO_PARTY, heardInParty, heardOutsideParty, type Heard } from '../heardIn';

const JOINED = 1_000;
const A = { id: 'partyA', joinedAt: JOINED };
const heard = (party: string | undefined, heardAt = JOINED + 1): Heard => ({
  node: 7,
  heardAt,
  ...(party !== undefined ? { party } : {}),
});

describe('heardOutsideParty: what a start forgets', () => {
  // [what was heard, the party now, forgotten in a free party, forgotten inside a club]
  it.each([
    ['in the current party', heard('partyA'), A, false, false],
    ['in another party', heard('partyB'), A, true, true],
    ['in a party, with none now', heard('partyA'), null, true, true],
    ['in no party, before joining', heard(NO_PARTY, JOINED - 1), A, true, false],
    ['in no party, after joining', heard(NO_PARTY), A, false, false],
    ['in no party, with none now', heard(NO_PARTY), null, false, false],
    ['by an older build, before joining', heard(undefined, JOINED - 1), A, true, false],
    ['by an older build, after joining', heard(undefined), A, false, false],
    ['by an older build, with no party now', heard(undefined), null, true, false],
  ] as const)('%s', (_what, thing, current, free, club) => {
    expect(heardOutsideParty(current, { wholeBoard: true })(thing)).toBe(free);
    expect(heardOutsideParty(current, { wholeBoard: false })(thing)).toBe(club);
  });
});

it('heardInParty picks only what was heard in that party', () => {
  const left = heardInParty('partyA');
  expect([heard('partyA'), heard('partyB'), heard(NO_PARTY), heard(undefined)].map(left)).toEqual([
    true,
    false,
    false,
    false,
  ]);
});
