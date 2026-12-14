// Billing's two ways to Stripe: Subscribe (the cycle, then Checkout) and Manage subscription
// (the customer portal), with what a failed redirect says.
import {
  type BillingInterval,
  CHECKOUT_CONFIRMING,
  CLUB_PRICING,
  ClubApiRequestError,
  isCheckoutOpen,
  type Plan,
} from '@huntclub/shared';
import { useState } from 'react';
import type { ClubApi } from '../api/types';
import { BusyButton } from '../components/BusyButton';
import { ChoiceGroup } from '../components/ChoiceGroup';
import { FormError } from '../components/FormError';
import { useBusyAction } from '../components/useBusyAction';
import { usePollWhile, useRefreshOnFocus } from '../components/usePolling';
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

type RedirectError = 'not_configured' | 'subscribed' | 'open' | 'failed';

export const REDIRECT_ERRORS: Record<RedirectError, string> = {
  not_configured: "Payments aren't set up yet. Check back soon.",
  // Checkout refused (409): the club subscribed since the page loaded, or in another tab.
  subscribed: 'This club already has a subscription. Change it under Manage subscription.',
  // Checkout refused (409 checkout_open): one started moments ago, Stripe has not confirmed it.
  open: CHECKOUT_CONFIRMING.refused,
  failed: 'Could not open the payment page. Try again.',
};

/** Which error copy a failed redirect gets: the club API's error code, else `failed`. */
function redirectError(e: unknown): RedirectError {
  if (!(e instanceof ClubApiRequestError)) return 'failed';
  if (e.code === 'not_configured') return 'not_configured';
  if (e.code === 'conflict') return 'subscribed';
  return e.code === 'checkout_open' ? 'open' : 'failed';
}

/**
 * Sends the browser to a Stripe page (Checkout or the portal), with the shared error copy;
 * `onRefused` hears why a redirect failed.
 */
function useStripeRedirect(onRefused?: (why: RedirectError) => void) {
  const { busy, failed: error, run } = useBusyAction<RedirectError>();
  const refused = (e: unknown) => {
    const why = redirectError(e);
    onRefused?.(why);
    return why;
  };
  const go = (open: () => Promise<string>) =>
    run(async () => navigateTo(await open()), refused, { staysBusy: true });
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

/**
 * A Checkout still open for the club (the club's plan read says when it started, or the club API
 * refused another: `checkout_open`): until Stripe confirms it (the plan loads entitled) or it
 * closes (isCheckoutOpen), Billing says the payment is being confirmed with Pay off, and checks
 * again on the polling schedule and when the tab is back in focus. `onCheckoutOpen` marks one open
 * from now.
 */
function useCheckoutConfirming(startedAt: string | undefined, reload: () => void) {
  const [openSince, setOpenSince] = useState<string | null>(null);
  const now = Date.now();
  const confirming = isCheckoutOpen(startedAt, now) || isCheckoutOpen(openSince, now);
  usePollWhile(confirming, reload);
  useRefreshOnFocus(() => {
    if (confirming) reload();
  });
  return { confirming, onCheckoutOpen: () => setOpenSince(new Date().toISOString()) };
}

/** Said over Pay while Stripe confirms a payment just started (useCheckoutConfirming). */
function CheckoutConfirming() {
  return (
    <Notice tone="info" title={CHECKOUT_CONFIRMING.title}>
      {CHECKOUT_CONFIRMING.line} {CHECKOUT_CONFIRMING.leftWithoutPaying}{' '}
      {CHECKOUT_CONFIRMING.restart}
    </Notice>
  );
}

/** What subscribing needs: the plans on sale and whether the next Checkout has the trial. */
interface SubscribeProps {
  api: ClubApi;
  plans: readonly Plan[];
  trial: boolean;
  /** When the club's last Checkout started, while it is open (ClubApi.getCheckoutStartedAt). */
  checkoutStartedAt?: string;
}

/**
 * Billing's way to pay, for a club that does not (shown under its plan card): Pay, and over it,
 * while a payment just started is being confirmed (useCheckoutConfirming), that it is, with Pay
 * off. `reload` loads the club's plan again (it leaves once Stripe confirms the payment).
 */
export function Subscribe(props: SubscribeProps & { reload: () => void }) {
  const { confirming, onCheckoutOpen } = useCheckoutConfirming(
    props.checkoutStartedAt,
    props.reload,
  );
  return (
    <>
      {confirming ? <CheckoutConfirming /> : null}
      <Pay {...props} confirming={confirming} onCheckoutOpen={onCheckoutOpen} />
    </>
  );
}

/**
 * Subscribe: the interval, then Stripe Checkout (with the free trial while the club has one).
 * Off while a payment is being confirmed (`confirming`); a refusal because one is open says so
 * (`onCheckoutOpen`).
 */
function Pay(props: SubscribeProps & { confirming: boolean; onCheckoutOpen: () => void }) {
  const [interval, setChosenInterval] = useState<BillingInterval>(CLUB_PRICING.defaultInterval);
  const checkout = useStripeRedirect((why) => {
    if (why === 'open') props.onCheckoutOpen();
  });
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
            disabled={props.confirming}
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
