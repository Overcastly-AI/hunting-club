// Billing's words that the job tests (e2e/) check too: a plain module, so they read them
// without the page.

/** A pilot plan's words: in place of the price, its last day's name, and the card's note. */
export const COMP_PLAN = {
  label: 'Complimentary',
  price: 'No charge',
  until: 'Complimentary until',
  note: 'A pilot plan: no card, nothing charged. Subscribe here to keep club features after it ends.',
} as const;
