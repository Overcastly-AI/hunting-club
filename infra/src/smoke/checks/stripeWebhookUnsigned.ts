import { expect, type SmokeContext } from '../context';

export async function stripeWebhookUnsigned({ check, fetch }: SmokeContext, webhook: string) {
  await check('Stripe webhook rejects an unsigned POST', async () => {
    const res = await fetch(webhook, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      // Not a real event, and no stripe-signature header: rejected before anything runs.
      body: '{"smoke":true}',
    });
    expect(res.status >= 400 && res.status < 500, `unsigned POST → ${res.status}`);
    return `unsigned POST → ${res.status}`;
  });
}
