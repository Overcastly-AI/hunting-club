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
        done
          ? 'Thank you. Club features turn on as soon as Stripe confirms the payment, usually within a minute.'
          : 'Nothing was charged. You can pay any time from the Billing page.'
      }
      actions={
        <Button asChild>
          <a href={`${ADMIN_PATH}${adminPageHash('billing')}`}>Back to club admin</a>
        </Button>
      }
    />
  );
}
