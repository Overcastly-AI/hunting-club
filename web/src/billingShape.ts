// Billing's shape: which parts its page draws for a club (UI review 2026-12-09, round 4). A
// trial's line, a notice above the cards or the offer to subscribe each change where Billing's
// cards land, and its placeholder cannot know them before the club loads. So the page remembers
// the club's last shape on this device, and the placeholder draws that shape (billingCards.tsx's
// BillingShape, in the app and in index.html's first paint, whose script reads it before the
// app runs: firstPaintBuild.tsx). Nothing else is kept: no dates, amounts or names. A club this
// device has not seen draws the first-visit shape (BILLING_FIRST_VISIT: a paid plan, no notice),
// so its content area is never blank while the club loads (UI review 2026-12-10: 7 s blank on
// slow 3G); its cards may move once, on that first load only, and a notice then eases in. A paid
// club never carries space for a notice it does not have. (No earlier source knows the shape:
// GET /me/clubs, which the shell has first, carries no subscription, and the shell's own
// subscription request runs beside Billing's.)
import { entitlementFor, isEntitledStatus, type Subscription } from '@huntclub/shared';
import { billingAlert } from './billingStatus';
import { fieldOf, rememberClubShape, rememberedClubShape, shapePartShown } from './clubShape';

/**
 * What the plan column shows: the plan card (`paid`), with its status line under Status (the free
 * trial, `trial`; the grace period, `pastDue`), with the offer to subscribe under it (`lapsed`),
 * or no plan card, the offer alone (`none`).
 */
export const BILLING_PLANS = ['paid', 'trial', 'pastDue', 'lapsed', 'none'] as const;
export type BillingPlanShape = (typeof BILLING_PLANS)[number];

/**
 * The notice above the cards: the trial ending, a payment past due (in its grace period, or
 * after it with club features off), set not to renew, or club features off without a plan.
 */
export const BILLING_NOTICES = [
  'trialEnding',
  'pastDue',
  'featuresOff',
  'renewalOff',
  'lapsed',
] as const;
export type BillingNotice = (typeof BILLING_NOTICES)[number];

/** The Subscribe card's offer, where it shows: the free trial, or paying from today. */
export const BILLING_OFFERS = ['trial', 'paid'] as const;
export type BillingOffer = (typeof BILLING_OFFERS)[number];

export interface BillingShapeState {
  plan: BillingPlanShape;
  notice: BillingNotice | null;
  offer: BillingOffer | null;
}

/** Club features are still on after a missed payment (its grace period). */
export const inGrace = (featuresUntil: string | undefined, now: number) =>
  featuresUntil !== undefined && Date.parse(featuresUntil) > now;

/** The notice a subscription needs above Billing's cards, if any. */
export function billingNotice(sub: Subscription, now = Date.now()): BillingNotice | null {
  switch (billingAlert(sub, now)) {
    case 'pastDue':
      return inGrace(entitlementFor(sub.clubId, sub).featuresUntil, now)
        ? 'pastDue'
        : 'featuresOff';
    case 'trialEnding':
      return 'trialEnding';
  }
  if (sub.cancelAtPeriodEnd && sub.paidThrough) return 'renewalOff';
  return isEntitledStatus(sub.status) ? null : 'lapsed';
}

/** Billing's shape for a club's subscription (null: none yet) and whether it has a free trial. */
export function billingShapeOf(
  sub: Subscription | null,
  trial: boolean,
  now = Date.now(),
): BillingShapeState {
  const offer: BillingOffer = trial ? 'trial' : 'paid';
  if (!sub) return { plan: 'none', notice: null, offer };
  const entitled = isEntitledStatus(sub.status);
  const plan: BillingPlanShape =
    billingAlert(sub, now) === 'pastDue'
      ? 'pastDue'
      : sub.status === 'trialing'
        ? 'trial'
        : entitled
          ? 'paid'
          : 'lapsed';
  return { plan, notice: billingNotice(sub, now), offer: entitled ? null : offer };
}

const isOneOf = <T extends string>(list: readonly T[], value: unknown): value is T =>
  (list as readonly unknown[]).includes(value);

/** A kept shape, as stored (clubShape.ts); null (not known) when it is not one. */
export function parseBillingShape(value: unknown): BillingShapeState | null {
  const plan = fieldOf(value, 'plan');
  if (!isOneOf(BILLING_PLANS, plan)) return null;
  const notice = fieldOf(value, 'notice');
  const offer = fieldOf(value, 'offer');
  return {
    plan,
    notice: isOneOf(BILLING_NOTICES, notice) ? notice : null,
    offer: isOneOf(BILLING_OFFERS, offer) ? offer : null,
  };
}

/**
 * A club this device has not seen: a paid plan with no notice (the plan card and the invoices
 * card), drawn from the same parts table as a kept paid shape (billingShapeOf's for an active
 * plan). Neutral: no notice or offer that a club may not have.
 */
export const BILLING_FIRST_VISIT: BillingShapeState = { plan: 'paid', notice: null, offer: null };

/** The shape this device last saw for the club it opened last; null when it has seen none. */
export const rememberedBillingShape = () => rememberedClubShape('billing', parseBillingShape);

/** Keeps `clubId`'s shape for its next cold load. */
export const rememberBillingShape = (clubId: string, shape: BillingShapeState) =>
  rememberClubShape('billing', clubId, { ...shape });

/** A notice part for each kind of notice (`notice-pastDue`: drawn for that notice alone). */
function noticeParts() {
  const parts = {} as Record<`notice-${BillingNotice}`, { notice: readonly BillingNotice[] }>;
  for (const kind of BILLING_NOTICES) parts[`notice-${kind}`] = { notice: [kind] };
  return parts;
}

/**
 * Each part of Billing's placeholder and the shapes that draw it: the invoices card in every
 * shape, a notice of each kind above the cards, the plan card without or with its status line,
 * the no-subscription notice and the Subscribe card with each offer. The app's placeholder draws
 * the parts its shape (remembered, else the first visit's) names (billingPartShown); the first paint draws them all and its stylesheet shows the ones the
 * attributes its script put on <html> name (firstPaintBuild.tsx).
 */
export const BILLING_SHAPE_PARTS = {
  ...noticeParts(),
  invoices: { plan: BILLING_PLANS },
  plan: { plan: ['paid', 'lapsed'] },
  'plan-line': { plan: ['trial', 'pastDue'] },
  'none-trial': { plan: ['none'], offer: ['trial'] },
  'none-paid': { plan: ['none'], offer: ['paid'] },
  'subscribe-trial': { offer: ['trial'] },
  'subscribe-paid': { offer: ['paid'] },
} as const satisfies Record<
  string,
  {
    plan?: readonly BillingPlanShape[];
    notice?: readonly BillingNotice[];
    offer?: readonly BillingOffer[];
  }
>;
export type BillingShapePart = keyof typeof BILLING_SHAPE_PARTS;

/** Whether the shape `state` draws `part` (shapePartShown). */
export const billingPartShown = (part: BillingShapePart, state: BillingShapeState) =>
  shapePartShown(BILLING_SHAPE_PARTS[part], { ...state });

/**
 * On <html>, from the first-paint script: the remembered shape's plan, notice and offer (the
 * first visit's when nothing is remembered). On each first-paint part: its name.
 */
export const BILLING_SHAPE_ATTRIBUTES = {
  plan: 'data-billing-plan',
  notice: 'data-billing-notice',
  offer: 'data-billing-offer',
} as const satisfies Record<keyof BillingShapeState, string>;
export const BILLING_PART_ATTRIBUTE = 'data-billing-part';
