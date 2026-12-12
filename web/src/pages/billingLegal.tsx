import {
  BILLING_AGREEMENT,
  type BillingInterval,
  REFUND_POLICY,
  renewalDisclosure,
  SEE_LEGAL,
  TRIAL_ONCE,
} from '@huntclub/shared';
import { formNote } from '../components/formText';
import { LegalSentence } from '../components/LegalSentence';

/**
 * Before payment, next to the start button (M4): the price, that it renews automatically and how
 * to cancel, then the agreement to the Terms and Privacy Policy, each a link.
 */
export function CheckoutConsent(props: { interval: BillingInterval; trial: boolean }) {
  return (
    <div className="grid gap-2">
      <p className={formNote}>{renewalDisclosure(props.interval, props.trial)}</p>
      <LegalSentence sentence={BILLING_AGREEMENT} />
    </div>
  );
}

/** The refund terms (owner decision, 2026-12-12), on every state of the Billing page. */
export function RefundTerms() {
  return (
    <section aria-label="Refunds" className="mt-6 grid max-w-[68ch] gap-2">
      <p className={formNote}>{REFUND_POLICY}</p>
      <p className={formNote}>{TRIAL_ONCE}</p>
      <LegalSentence sentence={SEE_LEGAL} />
    </section>
  );
}
