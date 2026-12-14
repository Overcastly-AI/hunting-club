// Billing's notices (billingCards.tsx's layout puts them above the cards): an Alert with its
// tone's icon, and what each notice about the club's plan says. A placeholder draws the same
// Alert, so it stands as tall as the notice will.
import { ENTITLEMENT_GRACE_DAYS } from '@huntclub/shared/entitlement';
import { Alert, AlertDescription, AlertTitle } from '@huntclub/ui/components/alert';
import { cn } from '@huntclub/ui/lib/utils';
import { CircleAlert, Info, TriangleAlert, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type { BillingNotice } from '../billingShape';
import { filledShape } from '../components/shapes';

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
 * frame, and appear at once under reduced motion. UI Director, PR 349 review: fading the whole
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
