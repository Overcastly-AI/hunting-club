import {
  BILLING_INTERVALS,
  CLUB_PRICING,
  entitlementFor,
  inDays,
  isEntitledStatus,
  SUBSCRIPTION_STATUS_LABELS,
  type Plan,
  type Subscription,
} from '@huntclub/shared';
import { Button } from '@huntclub/ui/components/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@huntclub/ui/components/card';
import { Radio } from 'lucide-react';
import { Fragment, useEffect, useState } from 'react';
import type { ClubApi } from '../api/types';
import {
  billingNotice,
  billingShapeOf,
  inGrace,
  rememberBillingShape,
  rememberedBillingShape,
} from '../billingShape';
import { billingAlert, clubStatus, onCompPlan, planLabel, type PlanPrice } from '../billingStatus';
import { FactList } from '../components/FactList';
import { COMP_PLAN } from './billingCopy';
import { RefundTerms } from './billingLegal';
import { formNote } from '../components/formText';
import { Loadable } from '../components/Loadable';
import { Page } from '../components/Page';
import { StatusBadge } from '../components/StatusBadge';
import { QUERIES } from '../components/queryCache';
import { useAsync } from '../components/useAsync';
import { formatDate } from '../format';
import { pageHref } from '../shell/routes';
import { ManageSubscription, offerOf, Subscribe } from './billingCheckout';
import {
  BillingLayout,
  InvoicesCard,
  NoSubscriptionNotice,
  PLAN_FACTS,
  PlanCardFrame,
  PlanValue,
  RENEWS_ON,
} from './billingCards';
import { AttentionNotice } from './billingNotices';

/** Billing never touches the mesh: said on every state of the page. */
export const MESH_STAYS_FREE =
  'The radio, chat and Ask for a Hand keep working whatever the billing status.';

/** The plan's facts' name (Status, Plan and the next date). */
export const SUBSCRIPTION_STRIP = 'Subscription';

export { NO_INVOICES, startPlanStep } from './billingCards';

/**
 * The club's plan and invoices (redesign spec 6.6): what needs attention, then two columns on a
 * desktop (the plan 1fr, the invoices 1.4fr). Stripe Checkout (the free trial first, while the
 * club and its creator have not used one) when the club needs to pay; Stripe's portal for the
 * card and the plan. Each load keeps the club's shape on this device for its placeholder
 * (billingShape.ts), so the next cold load draws the notice and cards where they land.
 */
export function Billing(props: { api: ClubApi }) {
  const billing = useBilling(props.api);
  const loaded = billing.status === 'ready' ? billing.value : null;
  // Nothing kept for the club: its placeholder held no notice, so one's words ease in (EASE_IN).
  const [firstLoad] = useState(() => rememberedBillingShape() === null);
  useEffect(() => {
    if (!loaded) return;
    const [sub, , trial, me] = loaded;
    const clubId = sub?.clubId ?? me?.clubId;
    if (clubId) rememberBillingShape(clubId, billingShapeOf(sub, trial));
  }, [loaded]);

  return (
    <Page title="Billing" description="Your club's plan, payment and invoices.">
      <Loadable state={billing} noClub={<PlansBeforeClub />} skeleton="billing">
        {([sub, plans, trial, , checkoutStartedAt]) => (
          <BillingLayout
            notice={sub ? <Attention subscription={sub} easeIn={firstLoad} /> : null}
            plan={
              <>
                <PlanCard api={props.api} subscription={sub} plans={plans} trial={trial} />
                {sub && isEntitledStatus(sub.status) ? null : (
                  <Subscribe
                    api={props.api}
                    plans={plans}
                    trial={trial}
                    checkoutStartedAt={checkoutStartedAt}
                    reload={billing.reload}
                  />
                )}
              </>
            }
            invoices={<InvoicesCard />}
          />
        )}
      </Loadable>
      <p className="mt-6 flex items-center gap-2 text-small text-muted-foreground">
        <Radio className="size-4 shrink-0" aria-hidden />
        {MESH_STAYS_FREE}
      </p>
      <RefundTerms />
    </Page>
  );
}

/** What Billing shows: the plan, the plans on sale, the trial, the membership, an open Checkout. */
function useBilling(api: ClubApi) {
  return useAsync(
    () =>
      Promise.all([
        api.getSubscription(),
        api.listPlans(),
        api.getTrialAvailable(),
        api.getMyMembership(),
        api.getCheckoutStartedAt(),
      ]),
    [api],
    { cache: QUERIES.billing, what: 'the club plan' },
  );
}

/** Prices for an admin who has not created the club yet. */
function PlansBeforeClub() {
  return (
    <Card className="max-w-column">
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Club plan
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4">
        <FactList
          label="Prices"
          facts={BILLING_INTERVALS.map((interval) => {
            const pricing = CLUB_PRICING.intervals[interval];
            return { label: pricing.label, value: pricing.price, hint: pricing.badge };
          })}
        />
        <p className={formNote}>{CLUB_PRICING.terms}</p>
        <p className={formNote}>Create your club first, then start the free trial here.</p>
      </CardContent>
      <CardFooter>
        <Button asChild>
          <a href={pageHref('club')}>Create your club</a>
        </Button>
      </CardFooter>
    </Card>
  );
}

/** What the date means: the trial's end, a missed payment, the last paid day of an ending plan, or renewal. */
function dateLabel(sub: Subscription): string {
  if (sub.status === 'trialing') return 'Free trial ends';
  // A missed payment: the date has passed, so it never reads as a renewal still to come.
  if (billingAlert(sub) === 'pastDue') return 'Payment was due';
  if (onCompPlan(sub)) return COMP_PLAN.until;
  return sub.cancelAtPeriodEnd || sub.status === 'canceled' ? 'Ends on' : RENEWS_ON;
}

/** What needs attention above the cards, if anything does (billingNotice says which). */
function Attention(props: { subscription: Subscription; easeIn: boolean }) {
  const sub = props.subscription;
  const kind = billingNotice(sub);
  if (!kind) return null;
  return (
    <AttentionNotice
      kind={kind}
      easeIn={props.easeIn}
      facts={{
        status: SUBSCRIPTION_STATUS_LABELS[sub.status],
        trialEndsIn: sub.paidThrough ? inDays(Date.parse(sub.paidThrough), Date.now()) : '',
        endsOn: sub.paidThrough ? formatDate(sub.paidThrough) : '',
      }}
    />
  );
}

/** The grace period under Status, before its last day ("… September 30, 2027"), and after it. */
export const GRACE_LINE = 'Club features on until';
export const FEATURES_OFF_LINE = 'Club features are off';

/** The free trial, said under Status while the club is on it. */
export const TRIAL_LINE = `On the ${CLUB_PRICING.trialDays}-day free trial`;

/**
 * The status line under Status: the free trial, or the grace period while a payment is past due;
 * none on a paid plan (its placeholder draws it only for a club last seen with it).
 */
function statusLine(sub: Subscription, featuresUntil: string | undefined, now: number) {
  if (billingAlert(sub, now) === 'pastDue')
    return featuresUntil && inGrace(featuresUntil, now)
      ? `${GRACE_LINE} ${formatDate(featuresUntil)}`
      : FEATURES_OFF_LINE;
  return sub.status === 'trialing' ? TRIAL_LINE : undefined;
}

/** The plan Card: its name and status, price and cycle, the next date, and Manage subscription. */
function PlanCard(props: {
  api: ClubApi;
  subscription: Subscription | null;
  plans: readonly Plan[];
  /** Whether the club's next Checkout starts with the free trial. */
  trial: boolean;
}) {
  const { subscription } = props;
  if (!subscription) return <NoSubscriptionNotice offer={offerOf(props.trial)} />;
  const comp = onCompPlan(subscription);
  return (
    <PlanCardFrame
      facts={
        <FactList
          label={SUBSCRIPTION_STRIP}
          className={PLAN_FACTS}
          facts={planFacts(subscription, props.plans, Date.now())}
        />
      }
      footer={
        // A pilot plan has no card or Stripe subscription to manage; one never paid has no portal.
        comp ? (
          <p className={formNote}>{COMP_PLAN.note}</p>
        ) : subscription.stripeCustomerId ? (
          <ManageSubscription api={props.api} />
        ) : null
      }
    />
  );
}

/** The plan card's facts: Status (and its line), the plan and its price, and the next date. */
function planFacts(subscription: Subscription, plans: readonly Plan[], now: number) {
  const { featuresUntil } = entitlementFor(subscription.clubId, subscription);
  const status = clubStatus(subscription, now);
  const plan = planLabel(subscription, plans);
  return [
    {
      label: 'Status',
      value: status ? (
        <StatusBadge status={status} />
      ) : (
        SUBSCRIPTION_STATUS_LABELS[subscription.status]
      ),
      hint: statusLine(subscription, featuresUntil, now),
    },
    {
      label: 'Plan',
      value: (
        <PlanValue
          name={plan.value}
          prices={onCompPlan(subscription) ? COMP_PLAN.price : <PlanPrices prices={plan.prices} />}
        />
      ),
    },
    // While trialing, paidThrough is the trial's end; on a pilot plan, its last day.
    {
      label: dateLabel(subscription),
      value: subscription.paidThrough ? formatDate(subscription.paidThrough) : 'Not paid yet',
    },
  ];
}

/** "$100 / year" under the plan's name: the amount in tabular figures, its cycle muted. */
function PlanPrices(props: { prices: readonly PlanPrice[] }) {
  return props.prices.map((price, i) => (
    <Fragment key={price.per}>
      {i ? <span className="text-body font-normal text-muted-foreground"> or </span> : null}
      {price.amount}
      <span className="text-body font-normal text-muted-foreground"> / {price.per}</span>
    </Fragment>
  ));
}
