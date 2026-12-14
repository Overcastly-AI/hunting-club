import { CHECKOUT_CONFIRMING } from '@huntclub/shared/checkoutOpen';
import { ADMIN_PATH, adminPageHash } from '@huntclub/shared/app';
import { Button } from '@huntclub/ui/components/button';
import { Page } from '../components/Page';
import { useDocumentTitle } from '../title';

/** Where Stripe Checkout sends the admin back to (CHECKOUT_RETURN_PATHS). */
export function CheckoutReturn(props: { outcome: 'done' | 'cancel' }) {
  const done = props.outcome === 'done';
  const title = done ? 'Payment received' : 'Payment cancelled';
  useDocumentTitle(title);
  return (
    <Page
      title={title}
      description={
        // Billing's words while Stripe confirms (it says the same until the payment lands).
        done
          ? `Thank you. ${CHECKOUT_CONFIRMING.line}`
          : `Nothing was charged. ${CHECKOUT_CONFIRMING.restart}`
      }
      actions={
        <Button asChild>
          <a href={`${ADMIN_PATH}${adminPageHash('billing')}`}>Back to club admin</a>
        </Button>
      }
    />
  );
}
