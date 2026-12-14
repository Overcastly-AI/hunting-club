import { CHECKOUT_OPEN_MINUTES, checkoutOpenSince, isCheckoutOpen } from '../checkoutOpen';

const START = '2026-12-14T12:00:00.000Z';
const at = (minutes: number) => Date.parse(START) + minutes * 60_000;

describe('a Checkout just started', () => {
  it(`counts as open for ${CHECKOUT_OPEN_MINUTES} minutes, then closes`, () => {
    expect(isCheckoutOpen(START, at(0))).toBe(true);
    expect(isCheckoutOpen(START, at(CHECKOUT_OPEN_MINUTES) - 1)).toBe(true);
    expect(isCheckoutOpen(START, at(CHECKOUT_OPEN_MINUTES))).toBe(false);
  });

  it('none started: nothing is open', () => {
    expect(isCheckoutOpen(undefined, at(0))).toBe(false);
    expect(isCheckoutOpen(null, at(0))).toBe(false);
  });

  it("gives the club API the earliest start still open, as the page's rule says", () => {
    const now = new Date(at(20)).toISOString();
    const since = checkoutOpenSince(now);
    expect(isCheckoutOpen(since, Date.parse(now))).toBe(false);
    expect(isCheckoutOpen(new Date(Date.parse(since) + 1).toISOString(), Date.parse(now))).toBe(
      true,
    );
  });
});
