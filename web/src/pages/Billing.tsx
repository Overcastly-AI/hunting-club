import { joinMeta } from '@huntclub/design';
import {
  BILLING_INTERVALS,
  type BillingInterval,
  CLUB_PRICING,
  ClubApiRequestError,
  ENTITLEMENT_GRACE_DAYS,
  entitlementFor,
  inDays,
  isEntitledStatus,
  SUBSCRIPTION_STATUS_LABELS,
  type Plan,
  type Subscription,
} from '@huntclub/shared';
import { Alert, AlertDescription, AlertTitle } from '@huntclub/ui/components/alert';
import { Button } from '@huntclub/ui/components/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@huntclub/ui/components/card';
import {
  CircleAlert,
  CreditCard,
  ExternalLink,
  Info,
  Radio,
  Receipt,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { Fragment, useState, type ReactNode } from 'react';
import type { ClubApi } from '../api/types';
import { billingAlert, clubStatus, planLabel, type PlanPrice } from '../billingStatus';
import { BusyButton } from '../components/BusyButton';
import { ChoiceGroup } from '../components/ChoiceGroup';
import { EmptyState } from '../components/EmptyState';
import { FactList } from '../components/FactList';
import { formError, formNote } from '../components/formText';
import { Loadable } from '../components/Loadable';
import { Page } from '../components/Page';
import { StatusBadge } from '../components/StatusBadge';
import { useAsync } from '../components/useAsync';
import { formatDate } from '../format';
import { navigateTo } from '../navigate';
import { pageHref } from '../shell/routes';
import { BILLING_GRID } from '../shell/layout';

/** Billing never touches the mesh: said on every state of the page. */
export const MESH_STAYS_FREE =
  'The radio, chat and Ask for a Hand keep working whatever the billing status.';

/** The plan's facts' name (Status, Plan and the next date). */
export const SUBSCRIPTION_STRIP = 'Subscription';

/** The invoice list's empty state: invoices are not listed on the web yet. */
export const NO_INVOICES = {
  title: 'No invoices yet',
  line: 'Invoices appear here once payments are set up.',
} as const;

/**
 * The club's plan and invoices (redesign spec 6.6): two columns on a desktop (the plan 1fr, the
 * invoices 1.4fr), with what needs attention above them. Stripe Checkout (the free trial first,
 * while the club and its creator have not used one) when the club needs to pay; Stripe's portal for the card and the plan.
 */
export function Billing(props: { api: ClubApi }) {
  const billing = useAsync(
    () =>
      Promise.all([
        props.api.getSubscription(),
        props.api.listPlans(),
        props.api.getTrialAvailable(),
      ]),
    [props.api],
    { cache: 'billing' },
  );

  return (
    <Page title="Billing" description="Your club's plan, payment and invoices.">
      <Loadable state={billing} noClub={<PlansBeforeClub />} skeleton="billing">
        {([sub, plans, trial]) => (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
            {sub ? attention(sub, entitlementFor(sub.clubId, sub).featuresUntil) : null}
            <div className={BILLING_GRID}>
              <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
                <PlanCard api={props.api} subscription={sub} plans={plans} trial={trial} />
                {sub && isEntitledStatus(sub.status) ? null : (
                  <Pay api={props.api} plans={plans} trial={trial} />
                )}
              </div>
              <Invoices />
            </div>
          </div>
        )}
      </Loadable>
      <p className="mt-6 flex items-center gap-2 text-small text-muted-foreground">
        <Radio className="size-4 shrink-0" aria-hidden />
        {MESH_STAYS_FREE}
      </p>
    </Page>
  );
}

/** "Yearly: $100/year · 2 months free", from CLUB_PRICING. */
const priceLabel = (interval: BillingInterval) => {
  const pricing = CLUB_PRICING.intervals[interval];
  return `${pricing.label}: ${joinMeta([pricing.price, pricing.badge])}`;
};

/** Prices for an admin who has not created the club yet. */
function PlansBeforeClub() {
  return (
    <Card className="max-w-xl">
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
  return sub.cancelAtPeriodEnd || sub.status === 'canceled' ? 'Ends on' : 'Renews on';
}

const ALERT_ICONS: Record<'warning' | 'destructive' | 'info', LucideIcon> = {
  warning: TriangleAlert,
  destructive: CircleAlert,
  info: Info,
};

/** An Alert with its tone's icon, a title and a line. */
function Notice(props: { tone: keyof typeof ALERT_ICONS; title: string; children: ReactNode }) {
  const Icon = ALERT_ICONS[props.tone];
  return (
    <Alert variant={props.tone}>
      <Icon aria-hidden />
      <AlertTitle>{props.title}</AlertTitle>
      <AlertDescription>{props.children}</AlertDescription>
    </Alert>
  );
}

/** The Alert for a subscription that needs attention, if it does. */
function attention(sub: Subscription, featuresUntil: string | undefined): ReactNode {
  const now = Date.now();
  switch (billingAlert(sub, now)) {
    case 'pastDue':
      return (
        <Notice tone="destructive" title={SUBSCRIPTION_STATUS_LABELS[sub.status]}>
          {inGrace(featuresUntil, now)
            ? 'Update the card under Manage subscription before the grace period ends.'
            : 'Club features are off until a payment goes through. Update the card under Manage subscription.'}
        </Notice>
      );
    case 'trialEnding':
      return (
        <Notice
          tone="warning"
          title={`The free trial ends ${inDays(Date.parse(sub.paidThrough!), now)}`}
        >
          Billing starts then. Change the plan or card under Manage subscription.
        </Notice>
      );
  }
  if (sub.cancelAtPeriodEnd && sub.paidThrough)
    return (
      <Notice tone="info" title="Set not to renew">
        The subscription ends on {formatDate(sub.paidThrough)}. Turn renewal back on under Manage
        subscription.
      </Notice>
    );
  if (!isEntitledStatus(sub.status))
    return (
      <Notice tone="warning" title={SUBSCRIPTION_STATUS_LABELS[sub.status]}>
        Club features need a subscription. Start one below.
      </Notice>
    );
  return null;
}

/** Club features are still on after a missed payment. */
const inGrace = (featuresUntil: string | undefined, now: number) =>
  featuresUntil !== undefined && Date.parse(featuresUntil) > now;

/** The grace period, as help text under Status: only while a payment is past due. */
function graceLine(sub: Subscription, featuresUntil: string | undefined, now: number) {
  if (billingAlert(sub, now) !== 'pastDue') return undefined;
  return featuresUntil && inGrace(featuresUntil, now)
    ? `Grace period: club features stay on until ${formatDate(featuresUntil)}, ${ENTITLEMENT_GRACE_DAYS} days after the paid period.`
    : 'The grace period is over: club features are off.';
}

/**
 * The next step to put the club on its plan: the free trial while the club and its creator have
 * not used one (trialAvailable), else subscribing. Billing and the Club created notice both say it.
 */
export const startPlanStep = (trial: boolean) =>
  trial ? CLUB_PRICING.cta : CLUB_PRICING.noTrial.cta;

/** The plan Card: its name and status, price and cycle, the next date, and Manage subscription. */
function PlanCard(props: {
  api: ClubApi;
  subscription: Subscription | null;
  plans: readonly Plan[];
  /** Whether the club's next Checkout starts with the free trial. */
  trial: boolean;
}) {
  const { subscription } = props;
  if (!subscription)
    return (
      <Notice tone="info" title="No subscription yet.">
        {startPlanStep(props.trial)} below. Club stands, zones and the property line reach members
        once the club is paid for.
      </Notice>
    );
  const now = Date.now();
  const { featuresUntil } = entitlementFor(subscription.clubId, subscription);
  const status = clubStatus(subscription, now);
  const plan = planLabel(subscription, props.plans);
  return (
    <Card>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Club plan
        </CardTitle>
      </CardHeader>
      <CardContent>
        <FactList
          label={SUBSCRIPTION_STRIP}
          className="grid gap-4"
          facts={[
            {
              label: 'Status',
              value: status ? (
                <StatusBadge status={status} />
              ) : (
                SUBSCRIPTION_STATUS_LABELS[subscription.status]
              ),
              hint: graceLine(subscription, featuresUntil, now),
            },
            {
              label: 'Plan',
              value: (
                <span className="grid gap-0.5">
                  {plan.value}
                  <PlanPrices prices={plan.prices} />
                </span>
              ),
              hint: plan.hint,
            },
            // While trialing, paidThrough is the trial's end.
            {
              label: dateLabel(subscription),
              value: subscription.paidThrough
                ? formatDate(subscription.paidThrough)
                : 'Not paid yet',
            },
          ]}
        />
      </CardContent>
      <CardFooter className="flex-col items-start">
        <ManageSubscription api={props.api} />
      </CardFooter>
    </Card>
  );
}

/** "$100 / year" under the plan's name: the amount in tabular figures, its cycle muted. */
function PlanPrices(props: { prices: readonly PlanPrice[] }) {
  return (
    <span data-slot="plan-price" className="text-stat tabular-nums">
      {props.prices.map((price, i) => (
        <Fragment key={price.per}>
          {i ? <span className="text-body font-normal text-muted-foreground"> or </span> : null}
          {price.amount}
          <span className="text-body font-normal text-muted-foreground"> / {price.per}</span>
        </Fragment>
      ))}
    </span>
  );
}

/** Invoices: not listed on the web yet, so an empty state says when they will be. */
function Invoices() {
  return (
    <section aria-labelledby="invoices">
      <Card>
        <CardHeader>
          <CardTitle id="invoices" role="heading" aria-level={2}>
            Invoices
          </CardTitle>
        </CardHeader>
        <CardContent>
          <EmptyState icon={Receipt} title={NO_INVOICES.title} titleAs="h3">
            {NO_INVOICES.line}
          </EmptyState>
        </CardContent>
      </Card>
    </section>
  );
}

type RedirectError = 'not_configured' | 'subscribed' | 'failed';

export const REDIRECT_ERRORS: Record<RedirectError, string> = {
  not_configured: "Payments aren't set up yet. Check back soon.",
  // Checkout refused (409): the club subscribed since the page loaded, or in another tab.
  subscribed: 'This club already has a subscription. Change it under Manage subscription.',
  failed: 'Could not open the payment page. Try again.',
};

/** Which error copy a failed redirect gets: the club API's error code, else `failed`. */
const redirectError = (e: unknown): RedirectError =>
  e instanceof ClubApiRequestError && e.code === 'not_configured'
    ? 'not_configured'
    : e instanceof ClubApiRequestError && e.code === 'conflict'
      ? 'subscribed'
      : 'failed';

/** Sends the browser to a Stripe page (Checkout or the portal), with the shared error copy. */
function useStripeRedirect() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<RedirectError | null>(null);
  const go = async (open: () => Promise<string>) => {
    setBusy(true);
    setError(null);
    try {
      navigateTo(await open());
    } catch (e) {
      setError(redirectError(e));
      setBusy(false);
    }
  };
  const alert = error ? (
    <p className={formError} role="alert">
      {REDIRECT_ERRORS[error]}
    </p>
  ) : null;
  return { busy, go, alert, error };
}

/** Change the plan or card, or cancel: Stripe's customer portal. */
function ManageSubscription(props: { api: ClubApi }) {
  const portal = useStripeRedirect();
  return (
    <>
      <BusyButton
        variant="outline"
        busy={portal.busy}
        busyLabel="Opening…"
        icon={<ExternalLink aria-hidden />}
        onClick={() => void portal.go(() => props.api.openBillingPortal())}
      >
        Manage subscription
      </BusyButton>
      {portal.alert}
    </>
  );
}

/** Subscribe: the interval, then Stripe Checkout (with the free trial while the club has one). */
function Pay(props: { api: ClubApi; plans: readonly Plan[]; trial: boolean }) {
  const [interval, setChosenInterval] = useState<BillingInterval>(CLUB_PRICING.defaultInterval);
  const checkout = useStripeRedirect();
  const plan = props.plans[0];

  if (!plan)
    return (
      <Notice tone="info" title="Payments are not open yet.">
        Check back soon.
      </Notice>
    );

  return (
    <section aria-labelledby="subscribe">
      <Card>
        <CardHeader>
          <CardTitle id="subscribe" role="heading" aria-level={2}>
            Subscribe the club
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <ChoiceGroup<BillingInterval>
            label="Billing"
            choices={BILLING_INTERVALS.map((option) => ({
              value: option,
              label: priceLabel(option),
              hint: props.trial
                ? CLUB_PRICING.intervals[option].trial
                : CLUB_PRICING.intervals[option].paid,
            }))}
            value={interval}
            onChange={setChosenInterval}
          />
          <p className={formNote}>
            {props.trial ? CLUB_PRICING.terms : CLUB_PRICING.noTrial.terms}
          </p>
          <p className={formNote}>
            Payment is handled by Stripe. You come back here when it is done.
          </p>
        </CardContent>
        <CardFooter className="flex-col items-start">
          <BusyButton
            busy={checkout.busy}
            busyLabel="Opening…"
            icon={<CreditCard aria-hidden />}
            onClick={() => void checkout.go(() => props.api.startCheckout(plan.id, interval))}
          >
            {startPlanStep(props.trial)}
          </BusyButton>
          {checkout.alert}
          {checkout.error === 'subscribed' ? <ManageSubscription api={props.api} /> : null}
        </CardFooter>
      </Card>
    </section>
  );
}
