// Billing's layout, cards and notices, which the page and its placeholder share (UI review
// 2026-12-09, round 3: the placeholder was 37 px short in its title and its Club plan card 127 px
// short, so the cards jumped twice on a cold load). The page (Billing.tsx) fills them with the
// club's plan; BillingShape (billingShapes.tsx) fills the same frames with placeholders of the
// same rows and words, and Loading draws it in the page, in the shell's skeleton and in
// index.html's first paint. The notices above the cards are billingNotices.tsx.
// Round 4: a trial's line, a notice above the cards or the offer to subscribe moved the cards, and
// a paid club must not carry their space. So the placeholder draws the shape this device last saw
// for the club (billingShape.ts), and for a club it has not seen the first visit's (a paid plan,
// no notice). Small and free of the page's own code: Loading is in the app's first chunk.
import { joinMeta } from '@huntclub/design/type';
import { BILLING_INTERVALS, CLUB_PRICING } from '@huntclub/shared/pricing';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@huntclub/ui/components/card';
import { CreditCard, ExternalLink, Receipt } from 'lucide-react';
import { Notice } from './billingNotices';
import type { ReactNode } from 'react';
import type { BillingOffer } from '../billingShape';
import { EmptyState } from '../components/EmptyState';
import { formNote } from '../components/formText';
import { steady, WordsShape } from '../components/shapes';
import { BILLING_GRID } from '../shell/layout';

/** The invoice list's empty state: invoices are not listed on the web yet. */
export const NO_INVOICES = {
  title: 'No invoices yet',
  line: 'Invoices appear here once payments are set up.',
} as const;

/** The Club plan card's name. */
const PLAN_TITLE = 'Club plan';
/** Manage subscription: the plan card's one action. */
export const MANAGE_SUBSCRIPTION = 'Manage subscription';
export const ManageIcon = ExternalLink;
/** The next date's name on a plan that renews (Billing's dateLabel names the others). */
export const RENEWS_ON = 'Renews on';

/**
 * The page's content (redesign spec 6.6): what needs attention, then two columns on a desktop
 * (the plan 1fr, the invoices 1.4fr), one on a phone.
 */
export function BillingLayout(props: {
  shape?: boolean;
  notice?: ReactNode;
  plan: ReactNode;
  invoices: ReactNode;
}) {
  return (
    <div
      data-slot="billing"
      data-shape={props.shape ? 'billing' : undefined}
      className="grid grid-cols-[minmax(0,1fr)] gap-4"
    >
      {props.notice}
      <div className={BILLING_GRID}>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4">{props.plan}</div>
        {props.invoices}
      </div>
    </div>
  );
}

/**
 * The next step to put the club on its plan: the free trial while the club and its creator have
 * not used one (trialAvailable), else subscribing. Billing and the Club created notice both say it.
 */
export const startPlanStep = (trial: boolean) =>
  trial ? CLUB_PRICING.cta : CLUB_PRICING.noTrial.cta;

/** The plan column before any subscription: what it takes, then the Subscribe card. */
export function NoSubscriptionNotice(props: { offer: BillingOffer; shape?: boolean }) {
  return (
    <Notice tone="info" title="No subscription yet." shape={props.shape}>
      {startPlanStep(props.offer === 'trial')} below. Club stands, zones and the property line reach
      members once the club is paid for.
    </Notice>
  );
}

/** The Club plan Card: its name, its facts and its action. */
export function PlanCardFrame(props: { shape?: boolean; facts: ReactNode; footer: ReactNode }) {
  return (
    <Card
      {...steady('plan')}
      data-shape={props.shape ? 'card' : undefined}
      aria-hidden={props.shape || undefined}
    >
      <CardHeader>
        {props.shape ? (
          <CardTitle>
            <WordsShape>{PLAN_TITLE}</WordsShape>
          </CardTitle>
        ) : (
          <CardTitle role="heading" aria-level={2}>
            {PLAN_TITLE}
          </CardTitle>
        )}
      </CardHeader>
      <CardContent>{props.facts}</CardContent>
      <CardFooter className="flex-col items-start">{props.footer}</CardFooter>
    </Card>
  );
}

/** The facts' list layout: one fact to a row. */
export const PLAN_FACTS = 'grid gap-4';

/** The Plan fact's value: the plan's name over its prices (`prices`: "$100 / year"). */
export function PlanValue(props: { name: ReactNode; prices: ReactNode }) {
  return (
    <span className="grid gap-0.5">
      {props.name}
      <span data-slot="plan-price" className="text-stat tabular-nums">
        {props.prices}
      </span>
    </span>
  );
}

/** "Yearly: $100/year · 2 months free", from CLUB_PRICING. */
const priceLabel = (interval: (typeof BILLING_INTERVALS)[number]) => {
  const pricing = CLUB_PRICING.intervals[interval];
  return `${pricing.label}: ${joinMeta([pricing.price, pricing.badge])}`;
};

/** Subscribing's billing cycles, each with what the offer means for it. */
export const offerChoices = (offer: BillingOffer) =>
  BILLING_INTERVALS.map((interval) => ({
    value: interval,
    label: priceLabel(interval),
    hint: CLUB_PRICING.intervals[interval][offer],
  }));

/** The Subscribe card's choice of cycle, named. */
export const CYCLE_CHOICE = 'Billing';

const SUBSCRIBE_TITLE = 'Subscribe the club';
const STRIPE_LINE = 'Payment is handled by Stripe. You come back here when it is done.';
export const SubscribeIcon = CreditCard;

/**
 * The Subscribe card: the cycle (`choices`), the offer's terms, who takes the payment, and its
 * button (`footer`); as a placeholder (`shape`), each in its words, unseen.
 */
export function SubscribeCardFrame(props: {
  offer: BillingOffer;
  choices: ReactNode;
  footer: ReactNode;
  shape?: boolean;
}) {
  const { shape } = props;
  const words = (text: string) => (shape ? <WordsShape>{text}</WordsShape> : text);
  const card = (
    <Card
      data-slot="subscribe-card"
      data-shape={shape ? 'card' : undefined}
      aria-hidden={shape || undefined}
    >
      <CardHeader>
        {shape ? (
          <CardTitle>{words(SUBSCRIBE_TITLE)}</CardTitle>
        ) : (
          <CardTitle id="subscribe" role="heading" aria-level={2}>
            {SUBSCRIBE_TITLE}
          </CardTitle>
        )}
      </CardHeader>
      <CardContent className="grid gap-4">
        {props.choices}
        <p className={formNote}>
          {words(props.offer === 'trial' ? CLUB_PRICING.terms : CLUB_PRICING.noTrial.terms)}
        </p>
        <p className={formNote}>{words(STRIPE_LINE)}</p>
      </CardContent>
      <CardFooter className="flex-col items-start">{props.footer}</CardFooter>
    </Card>
  );
  return shape ? card : <section aria-labelledby="subscribe">{card}</section>;
}

/** Invoices: not listed on the web yet, so an empty state says when they will be. */
export function InvoicesCard(props: { shape?: boolean }) {
  const { shape } = props;
  const card = (
    <Card
      {...steady('invoices')}
      data-shape={shape ? 'card' : undefined}
      aria-hidden={shape || undefined}
    >
      <CardHeader>
        {shape ? (
          <CardTitle>
            <WordsShape>Invoices</WordsShape>
          </CardTitle>
        ) : (
          <CardTitle id="invoices" role="heading" aria-level={2}>
            Invoices
          </CardTitle>
        )}
      </CardHeader>
      <CardContent>
        <EmptyState icon={Receipt} title={NO_INVOICES.title} titleAs="h3" shape={shape}>
          {NO_INVOICES.line}
        </EmptyState>
      </CardContent>
    </Card>
  );
  return shape ? card : <section aria-labelledby="invoices">{card}</section>;
}
