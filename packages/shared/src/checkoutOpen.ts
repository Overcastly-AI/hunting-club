// A Stripe Checkout just started (Billing's Pay): until Stripe's webhook says the club pays, the
// club API refuses another Checkout for the club (`checkout_open`) and Billing says the payment
// is being confirmed, with Pay off, so an admin can't be charged twice for one club. One window
// for both, so the page and the API never disagree.

/** How long after a Checkout starts it counts as open: Stripe's webhook lands well inside it. */
export const CHECKOUT_OPEN_MINUTES = 15;
const CHECKOUT_OPEN_MS = CHECKOUT_OPEN_MINUTES * 60_000;

/** Whether a Checkout started at `startedAt` (ISO) still counts as open at `now` (ms). */
export const isCheckoutOpen = (startedAt: string | null | undefined, now: number): boolean =>
  startedAt != null && now - Date.parse(startedAt) < CHECKOUT_OPEN_MS;

/** The earliest start (ISO) of a Checkout still open at `now` (ISO): the club API's condition. */
export const checkoutOpenSince = (now: string): string =>
  new Date(Date.parse(now) - CHECKOUT_OPEN_MS).toISOString();

/** What Billing and Checkout's return page say while Stripe confirms the payment. */
export const CHECKOUT_CONFIRMING = {
  title: 'Confirming payment…',
  line: 'Club features turn on as soon as Stripe confirms the payment, usually within a minute.',
  /** When another Checkout may start: Billing (for an admin who left Stripe) and a cancel. */
  restart: `You can start again from Billing ${CHECKOUT_OPEN_MINUTES} minutes after the payment page opened.`,
  leftWithoutPaying: 'Left the payment page without paying?',
  /** The club API refused another Checkout (`checkout_open`): one is already under way. */
  refused:
    'A payment for this club is already under way. Club features turn on once Stripe confirms it.',
} as const;
