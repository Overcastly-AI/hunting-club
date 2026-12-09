// Billing's layout and cards, which the page and its placeholder share (UI review 2026-12-09,
// round 3: the placeholder was 37 px short in its title and its Club plan card 127 px short, so
// the cards jumped twice on a cold load). The page (Billing.tsx) fills them with the club's plan;
// BillingShape fills the same frames with placeholders of the same rows, and Loading draws it in
// the page, in the shell's skeleton and in index.html's first paint. Small and free of the page's
// own code: Loading is in the app's first chunk. Round 4: the plan card is the same height in
// every state (its status line is held, empty on a paid plan) and what needs attention comes after
// the cards (BILLING_PLACE), so a trial or an alert moves nothing either.
import { Button } from '@huntclub/ui/components/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@huntclub/ui/components/card';
import { ExternalLink, Receipt } from 'lucide-react';
import type { ReactNode } from 'react';
import { EmptyState } from '../components/EmptyState';
import { FactListShape } from '../components/FactList';
import { filledShape, LineShape, steady, WordsShape } from '../components/shapes';
import { StatusBadge } from '../components/StatusBadge';
import { BILLING_GRID, BILLING_PLACE } from '../shell/layout';

/** The invoice list's empty state: invoices are not listed on the web yet. */
export const NO_INVOICES = {
  title: 'No invoices yet',
  line: 'Invoices appear here once payments are set up.',
} as const;

/** The Club plan card's name. */
const PLAN_TITLE = 'Club plan';
/** Manage subscription: the plan card's one action. */
export const MANAGE_SUBSCRIPTION = 'Manage subscription';
export const ManageIcon = ExternalLink;
/** The next date's name on a plan that renews (Billing's dateLabel names the others). */
export const RENEWS_ON = 'Renews on';

/**
 * The page's content (redesign spec 6.6): two columns on a desktop (the plan 1fr, the invoices
 * 1.4fr), one on a phone, and what needs attention after the plan (BILLING_PLACE).
 */
export function BillingLayout(props: {
  shape?: boolean;
  notice?: ReactNode;
  plan: ReactNode;
  invoices: ReactNode;
}) {
  return (
    <div data-shape={props.shape ? 'billing' : undefined} className={BILLING_GRID}>
      <div className={`${BILLING_PLACE.plan} grid grid-cols-[minmax(0,1fr)] gap-4`}>
        {props.plan}
      </div>
      {props.notice ? (
        <div data-slot="billing-notice" className={BILLING_PLACE.notice}>
          {props.notice}
        </div>
      ) : null}
      <div className={BILLING_PLACE.invoices}>{props.invoices}</div>
    </div>
  );
}

/** The Club plan Card: its name, its facts and its action. */
export function PlanCardFrame(props: { shape?: boolean; facts: ReactNode; footer: ReactNode }) {
  return (
    <Card
      {...steady('plan')}
      data-shape={props.shape ? 'card' : undefined}
      aria-hidden={props.shape || undefined}
    >
      <CardHeader>
        {props.shape ? (
          <CardTitle>
            <WordsShape>{PLAN_TITLE}</WordsShape>
          </CardTitle>
        ) : (
          <CardTitle role="heading" aria-level={2}>
            {PLAN_TITLE}
          </CardTitle>
        )}
      </CardHeader>
      <CardContent>{props.facts}</CardContent>
      <CardFooter className="flex-col items-start">{props.footer}</CardFooter>
    </Card>
  );
}

/** The facts' list layout: one fact to a row. */
export const PLAN_FACTS = 'grid gap-4';

/**
 * The Status fact holds its line (the free trial, the grace period, or nothing on a paid plan),
 * so the plan card is one height in every state, as its placeholder is.
 */
export const STATUS_FACT = { keepHintLine: true } as const;

/** The Plan fact's value: the plan's name over its prices (`prices`: "$100 / year"). */
export function PlanValue(props: { name: ReactNode; prices: ReactNode }) {
  return (
    <span className="grid gap-0.5">
      {props.name}
      <span data-slot="plan-price" className="text-stat tabular-nums">
        {props.prices}
      </span>
    </span>
  );
}

/** Invoices: not listed on the web yet, so an empty state says when they will be. */
export function InvoicesCard(props: { shape?: boolean }) {
  const { shape } = props;
  const card = (
    <Card
      {...steady('invoices')}
      data-shape={shape ? 'card' : undefined}
      aria-hidden={shape || undefined}
    >
      <CardHeader>
        {shape ? (
          <CardTitle>
            <WordsShape>Invoices</WordsShape>
          </CardTitle>
        ) : (
          <CardTitle id="invoices" role="heading" aria-level={2}>
            Invoices
          </CardTitle>
        )}
      </CardHeader>
      <CardContent>
        <EmptyState icon={Receipt} title={NO_INVOICES.title} titleAs="h3" shape={shape}>
          {NO_INVOICES.line}
        </EmptyState>
      </CardContent>
    </Card>
  );
  return shape ? card : <section aria-labelledby="invoices">{card}</section>;
}

/**
 * Billing while its plan loads: the same layout and cards as the page, the plan card with its
 * rows (Status and its held line, Plan and price, the next date, Manage subscription) as
 * placeholders of their own size, and the invoices card as its empty state. Every subscribed
 * club's cards land where these stand (a trial, a notice); only a club with no subscription, whose
 * plan card is the offer to subscribe, differs.
 */
export function BillingShape() {
  return (
    <BillingLayout
      shape
      plan={
        <PlanCardFrame
          shape
          facts={
            <FactListShape
              className={PLAN_FACTS}
              facts={[
                {
                  label: <WordsShape>Status</WordsShape>,
                  value: <StatusBadge status="active" className={filledShape} />,
                  ...STATUS_FACT,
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
                  label: <WordsShape>{RENEWS_ON}</WordsShape>,
                  value: <LineShape className="w-40" />,
                },
              ]}
            />
          }
          footer={
            <Button asChild variant="outline" className={filledShape}>
              <span data-shape="button" aria-hidden>
                <ManageIcon aria-hidden />
                {MANAGE_SUBSCRIPTION}
              </span>
            </Button>
          }
        />
      }
      invoices={<InvoicesCard shape />}
    />
  );
}
