// Billing's placeholder (BillingShape): the page's own frames from billingCards.tsx, filled with
// placeholders of the same rows and words, in the shape this device last saw for the club. Small
// and free of the page's own code: Loading is in the app's first chunk.
import { SUBSCRIPTION_STATUS_LABELS } from '@huntclub/shared/enums';
import { inDays } from '@huntclub/shared/needsYou';
import { DAY_MS } from '@huntclub/shared/time';
import { Button } from '@huntclub/ui/components/button';
import type { LucideIcon } from 'lucide-react';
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
import { ChoiceGroupShape } from '../components/choiceFrame';
import { FactListShape } from '../components/FactList';
import { BILLING_PART_ATTRIBUTE, InFirstPaint } from '../components/firstPaint';
import { filledShape, LineShape, WordsShape } from '../components/shapes';
import { StatusBadge } from '../components/StatusBadge';
import { formatDate } from '../format';
import {
  BillingLayout,
  CYCLE_CHOICE,
  InvoicesCard,
  MANAGE_SUBSCRIPTION,
  ManageIcon,
  NoSubscriptionNotice,
  offerChoices,
  PLAN_FACTS,
  PlanCardFrame,
  PlanValue,
  RENEWS_ON,
  startPlanStep,
  SubscribeCardFrame,
  SubscribeIcon,
} from './billingCards';
import { AttentionNotice, type NoticeFacts } from './billingNotices';
import { COMP_PLAN } from './billingCopy';

/**
 * A notice's facts as its placeholder words them: each kind's own status, a trial ending in two
 * days and a long month's date (the words differ by a few letters from the club's own).
 */
const sampleFacts = (kind: BillingNotice): NoticeFacts => ({
  status: SUBSCRIPTION_STATUS_LABELS[kind === 'lapsed' ? 'canceled' : 'past_due'],
  trialEndsIn: inDays(2 * DAY_MS, 0),
  endsOn: formatDate('2027-09-30T00:00:00.000Z'),
});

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
