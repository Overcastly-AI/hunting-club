// Billing's layout, cards and notices, which the page and its placeholder share (UI review
// 2026-12-09, round 3: the placeholder was 37 px short in its title and its Club plan card 127 px
// short, so the cards jumped twice on a cold load). The page (Billing.tsx) fills them with the
// club's plan; BillingShape fills the same frames with placeholders of the same rows and words,
// and Loading draws it in the page, in the shell's skeleton and in index.html's first paint.
// Round 4: a trial's line, a notice above the cards or the offer to subscribe moved the cards, and
// a paid club must not carry their space. So the placeholder draws the shape this device last saw
// for the club (billingShape.ts), and for a club it has not seen the first visit's (a paid plan,
// no notice). Small and free of the page's own code: Loading is in the app's first chunk.
import { joinMeta } from '@huntclub/design/type';
import { ENTITLEMENT_GRACE_DAYS } from '@huntclub/shared/entitlement';
import { SUBSCRIPTION_STATUS_LABELS } from '@huntclub/shared/enums';
import { inDays } from '@huntclub/shared/needsYou';
import { BILLING_INTERVALS, CLUB_PRICING } from '@huntclub/shared/pricing';
import { DAY_MS } from '@huntclub/shared/time';
import { Alert, AlertDescription, AlertTitle } from '@huntclub/ui/components/alert';
import { Button } from '@huntclub/ui/components/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@huntclub/ui/components/card';
import {
  CircleAlert,
  CreditCard,
  ExternalLink,
  Info,
  Receipt,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@huntclub/ui/lib/utils';
import { Fragment, useContext, useState, type ReactNode } from 'react';
import {
  BILLING_FIRST_VISIT,
  BILLING_NOTICES,
  BILLING_OFFERS,
  billingPartShown,
  rememberedBillingShape,
  type BillingNotice,
  type BillingOffer,
  type BillingShapePart,
} from '../billingShape';
import { COMP_PLAN } from './billingCopy';
import { ChoiceGroupShape } from '../components/choiceFrame';
import { EmptyState } from '../components/EmptyState';
import { FactListShape } from '../components/FactList';
import { InFirstPaint, BILLING_PART_ATTRIBUTE } from '../components/firstPaint';
import { formNote } from '../components/formText';
import { filledShape, LineShape, steady, WordsShape } from '../components/shapes';
import { StatusBadge } from '../components/StatusBadge';
import { formatDate } from '../format';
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

const ALERT_ICONS: Record<'warning' | 'destructive' | 'info', LucideIcon> = {
  warning: TriangleAlert,
  destructive: CircleAlert,
  info: Info,
};

/**
 * An Alert with its tone's icon, a title and a line; as a placeholder (`shape`), the same Alert
 * on the placeholder's fill, its words unseen, so it stands as tall as the notice will.
 */
export function Notice(props: {
  tone: keyof typeof ALERT_ICONS;
  title: string;
  children: ReactNode;
  shape?: boolean;
  /** Its words fade in (EASE_IN): its place was not held, on a club's first load. */
  easeIn?: boolean;
}) {
  const Icon = ALERT_ICONS[props.tone];
  return (
    <Alert
      variant={props.tone}
      className={cn(props.shape && filledShape, props.easeIn && EASE_IN)}
      data-shape={props.shape ? 'notice' : undefined}
      aria-hidden={props.shape || undefined}
    >
      <Icon aria-hidden />
      <AlertTitle>{props.title}</AlertTitle>
      <AlertDescription>{props.children}</AlertDescription>
    </Alert>
  );
}

/**
 * A notice that comes in where no placeholder held its place (a club's first load on this
 * device, nothing kept). Its box (tint, border, space) is drawn whole in the frame the cards move
 * to their place; only its icon and words fade in over motion.base (200 ms), starting on that
 * frame, and appear at once under reduced motion. UI Director, #349 review: fading the whole
 * Alert from opacity 0 left its slot reading empty for 50-150 ms (a faint tint at low opacity,
 * and the animation's first frames) before the notice showed.
 */
export const EASE_IN = 'motion-safe:*:animate-in motion-safe:*:fade-in-0 *:duration-200 *:ease-out';

/** What a notice says about the club: its status, when its trial ends, when its plan ends. */
export interface NoticeFacts {
  /** The subscription's status label ("Past due", "Canceled"). */
  status: string;
  /** "in 2 days" (inDays). */
  trialEndsIn: string;
  /** "August 1, 2027". */
  endsOn: string;
}

/** Each notice's tone, title and line. */
const NOTICES: Record<
  BillingNotice,
  (facts: NoticeFacts) => { tone: keyof typeof ALERT_ICONS; title: string; line: string }
> = {
  pastDue: (f) => ({
    tone: 'destructive',
    title: f.status,
    line: `Update the card under Manage subscription. Club features stay on for ${ENTITLEMENT_GRACE_DAYS} days after the paid period, then stop until a payment goes through.`,
  }),
  featuresOff: (f) => ({
    tone: 'destructive',
    title: f.status,
    line: 'Club features are off until a payment goes through. Update the card under Manage subscription.',
  }),
  trialEnding: (f) => ({
    tone: 'warning',
    title: `The free trial ends ${f.trialEndsIn}`,
    line: 'Billing starts then. Change the plan or card under Manage subscription.',
  }),
  renewalOff: (f) => ({
    tone: 'info',
    title: 'Set not to renew',
    line: `The subscription ends on ${f.endsOn}. Turn renewal back on under Manage subscription.`,
  }),
  lapsed: (f) => ({
    tone: 'warning',
    title: f.status,
    line: 'Club features need a subscription. Subscribe the club to turn them back on.',
  }),
};

/** What needs attention above Billing's cards (billingNotice says which). */
export function AttentionNotice(props: {
  kind: BillingNotice;
  facts: NoticeFacts;
  shape?: boolean;
  easeIn?: boolean;
}) {
  const { tone, title, line } = NOTICES[props.kind](props.facts);
  return (
    <Notice tone={tone} title={title} shape={props.shape} easeIn={props.easeIn}>
      {line}
    </Notice>
  );
}

/**
 * A notice's facts as its placeholder words them: each kind's own status, a trial ending in two
 * days and a long month's date (the words differ by a few letters from the club's own).
 */
const sampleFacts = (kind: BillingNotice): NoticeFacts => ({
  status: SUBSCRIPTION_STATUS_LABELS[kind === 'lapsed' ? 'canceled' : 'past_due'],
  trialEndsIn: inDays(2 * DAY_MS, 0),
  endsOn: formatDate('2027-09-30T00:00:00.000Z'),
});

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

/** A Button's place: the button itself on the fill, its icon and words unseen. */
function ButtonShape(props: { icon: LucideIcon; variant?: 'outline'; children: string }) {
  return (
    <Button asChild variant={props.variant} className={filledShape}>
      <span data-shape="button" aria-hidden>
        <props.icon aria-hidden />
        {props.children}
      </span>
    </Button>
  );
}

/**
 * The plan card while it loads: Status (with its line under it on a trial or a missed payment,
 * `line`), Plan and price, the next date and Manage subscription (a pilot plan, `comp`: its last
 * day and its note), each a placeholder of its size.
 */
function PlanCardShape(props: { line: boolean; comp?: boolean }) {
  return (
    <PlanCardFrame
      shape
      facts={
        <FactListShape
          className={PLAN_FACTS}
          facts={[
            {
              label: <WordsShape>Status</WordsShape>,
              value: <StatusBadge status="active" className={filledShape} />,
              hint: props.line ? <LineShape className="w-40" /> : undefined,
            },
            {
              label: <WordsShape>Plan</WordsShape>,
              value: (
                <PlanValue
                  name={<LineShape className="w-16" />}
                  prices={<LineShape className="w-28" />}
                />
              ),
            },
            {
              label: <WordsShape>{props.comp ? COMP_PLAN.until : RENEWS_ON}</WordsShape>,
              value: <LineShape className="w-40" />,
            },
          ]}
        />
      }
      footer={
        props.comp ? (
          <LineShape className="w-full" />
        ) : (
          <ButtonShape icon={ManageIcon} variant="outline">
            {MANAGE_SUBSCRIPTION}
          </ButtonShape>
        )
      }
    />
  );
}

/** The Subscribe card while it loads, with `offer`'s words. */
function SubscribeCardShape(props: { offer: BillingOffer }) {
  return (
    <SubscribeCardFrame
      shape
      offer={props.offer}
      choices={<ChoiceGroupShape label={CYCLE_CHOICE} choices={offerChoices(props.offer)} />}
      footer={
        <ButtonShape icon={SubscribeIcon}>{startPlanStep(props.offer === 'trial')}</ButtonShape>
      }
    />
  );
}

/**
 * Billing while its plan loads: the same layout, notices and cards as the page, in the shape
 * this device last saw for the club (billingShape.ts): its notice, the plan card with its rows
 * (and the status line a trial or a missed payment has) or the no-subscription notice, the
 * Subscribe card where it shows, and the invoices card as its empty state. A club it has not seen
 * draws the first visit's shape (BILLING_FIRST_VISIT: the plan card and the invoices card), so
 * the content area is never blank; its cards may move once when the club's plan differs. The
 * shape is read once, so a placeholder never changes shape. In index.html's first
 * paint, before anything has run, every part is drawn, each named (BILLING_PART_ATTRIBUTE), and
 * the first paint's stylesheet shows the ones the shape its script read names
 * (firstPaintBuild.tsx).
 */
export function BillingShape() {
  const firstPaint = useContext(InFirstPaint);
  const [shape] = useState(() =>
    firstPaint ? null : (rememberedBillingShape() ?? BILLING_FIRST_VISIT),
  );
  const part = (name: BillingShapePart, node: ReactNode) =>
    shape === null ? (
      <div key={name} {...{ [BILLING_PART_ATTRIBUTE]: name }}>
        {node}
      </div>
    ) : billingPartShown(name, shape) ? (
      <Fragment key={name}>{node}</Fragment>
    ) : null;
  return (
    <BillingLayout
      shape
      notice={BILLING_NOTICES.map((kind) =>
        part(`notice-${kind}`, <AttentionNotice kind={kind} facts={sampleFacts(kind)} shape />),
      )}
      plan={
        <>
          {part('plan', <PlanCardShape line={false} />)}
          {part('plan-line', <PlanCardShape line />)}
          {part('plan-comp', <PlanCardShape line={false} comp />)}
          {BILLING_OFFERS.map((offer) =>
            part(`none-${offer}`, <NoSubscriptionNotice offer={offer} shape />),
          )}
          {BILLING_OFFERS.map((offer) =>
            part(`subscribe-${offer}`, <SubscribeCardShape offer={offer} />),
          )}
        </>
      }
      invoices={part('invoices', <InvoicesCard shape />)}
    />
  );
}
