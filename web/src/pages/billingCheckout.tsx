// Billing's two ways to Stripe: Subscribe (the cycle, then Checkout) and Manage subscription
// (the customer portal), with what a failed redirect says.
import {
  type BillingInterval,
  CLUB_PRICING,
  ClubApiRequestError,
  type Plan,
} from '@huntclub/shared';
import { useState } from 'react';
import type { ClubApi } from '../api/types';
import { BusyButton } from '../components/BusyButton';
import { ChoiceGroup } from '../components/ChoiceGroup';
import { FormError } from '../components/FormError';
import { useBusyAction } from '../components/useBusyAction';
import { navigateTo } from '../navigate';
import type { BillingOffer } from '../billingShape';
import {
  CYCLE_CHOICE,
  MANAGE_SUBSCRIPTION,
  ManageIcon,
  offerChoices,
  startPlanStep,
  SubscribeCardFrame,
  SubscribeIcon,
} from './billingCards';
import { Notice } from './billingNotices';
import { CheckoutConsent } from './billingLegal';

/** The offer subscribing makes: the free trial while the club has one. */
export const offerOf = (trial: boolean): BillingOffer => (trial ? 'trial' : 'paid');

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
  const { busy, failed: error, run } = useBusyAction<RedirectError>();
  const go = (open: () => Promise<string>) =>
    run(async () => navigateTo(await open()), redirectError, { staysBusy: true });
  const alert = <FormError>{error ? REDIRECT_ERRORS[error] : null}</FormError>;
  return { busy, go, alert, error };
}

/** Change the plan or card, or cancel: Stripe's customer portal. */
export function ManageSubscription(props: { api: ClubApi }) {
  const portal = useStripeRedirect();
  return (
    <>
      <BusyButton
        variant="outline"
        busy={portal.busy}
        busyLabel="Opening…"
        icon={<ManageIcon aria-hidden />}
        onClick={() => void portal.go(() => props.api.openBillingPortal())}
      >
        {MANAGE_SUBSCRIPTION}
      </BusyButton>
      {portal.alert}
    </>
  );
}

/** Subscribe: the interval, then Stripe Checkout (with the free trial while the club has one). */
export function Pay(props: { api: ClubApi; plans: readonly Plan[]; trial: boolean }) {
  const [interval, setChosenInterval] = useState<BillingInterval>(CLUB_PRICING.defaultInterval);
  const checkout = useStripeRedirect();
  const plan = props.plans[0];

  if (!plan)
    return (
      <Notice tone="info" title="Payments are not open yet.">
        Check back soon.
      </Notice>
    );

  const offer = offerOf(props.trial);
  return (
    <SubscribeCardFrame
      offer={offer}
      choices={
        <ChoiceGroup<BillingInterval>
          label={CYCLE_CHOICE}
          choices={offerChoices(offer)}
          value={interval}
          onChange={setChosenInterval}
        />
      }
      footer={
        <>
          <BusyButton
            busy={checkout.busy}
            busyLabel="Opening…"
            icon={<SubscribeIcon aria-hidden />}
            onClick={() => void checkout.go(() => props.api.startCheckout(plan.id, interval))}
          >
            {startPlanStep(props.trial)}
          </BusyButton>
          <CheckoutConsent interval={interval} trial={props.trial} />
          {checkout.alert}
          {checkout.error === 'subscribed' ? <ManageSubscription api={props.api} /> : null}
        </>
      }
    />
  );
}
