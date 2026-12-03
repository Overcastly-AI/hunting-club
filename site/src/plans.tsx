// Free and Club, side by side, with the club's billing period switched by tabs that need no
// script: the default period shows, and the other one's panel shows while it is the URL's
// :target. One source for the home page's pricing band and the /pricing page.
import {
  type BillingInterval,
  CLUB_PRICING,
  FREE_PARTY_MAX_MEMBERS,
  formatUsd,
} from '@huntclub/shared';
import { Badge } from '@huntclub/ui/components/badge';
import { Card } from '@huntclub/ui/components/card';
import { tabsListClass, tabsTriggerClass } from '@huntclub/ui/components/tabs';
import { cn } from '@huntclub/ui/lib/utils';
import type { ReactNode } from 'react';
import { LinkButton, Ticks } from './layout';
import { GET_THE_APP, START_A_CLUB } from './routes';

const { intervals, defaultInterval } = CLUB_PRICING;

/** The periods in tab order, the default first. */
export const PERIODS: readonly BillingInterval[] = [
  defaultInterval,
  ...(Object.keys(intervals) as BillingInterval[]).filter((i) => i !== defaultInterval),
];

export const FREE_TICKS = [
  'Live map, sunrise and sunset, and the last known wind',
  `Party chat and check-in for up to ${FREE_PARTY_MAX_MEMBERS} people`,
  'Ask for a Hand, and an alert if someone is not back after sunset',
] as const;

export const CLUB_TICKS = [
  'The property line, stands and areas on every member’s map',
  'A roster, invites and guest passes',
  'A clubhouse board that replaces the paper sign-in sheet',
] as const;

/** "$100" and "per year, per club": the amount set large, its unit muted. */
export const clubPrice = (interval: BillingInterval) => ({
  amount: intervals[interval].amount,
  unit: `per ${interval}, per club`,
});

/** The id of a period's panel: the default has none (it shows with no :target). */
export const periodId = (id: string, interval: BillingInterval) => `${id}-${interval}`;

function Price(props: { amount: string; unit: string }) {
  return (
    <p className="flex flex-wrap items-baseline gap-x-2 text-price tabular-nums">
      {props.amount}
      <span className="text-body text-muted-foreground">{props.unit}</span>
    </p>
  );
}

function Plan(props: { title: string; children: ReactNode }) {
  return (
    <Card className="gap-4 p-6">
      <h3 className="text-title">{props.title}</h3>
      {props.children}
    </Card>
  );
}

/** The tab rows' name; each also names its shown period, as only one is ever visible. */
export const BILLING_PERIOD_LABEL = 'Club billing period';

/**
 * The two plans. `id` is the section's own id: the default period's tab links to it, the other
 * period's to its panel. `primary` makes the club's button the page's one orange action; else it
 * is the high-contrast solid button (the home page's orange stays in its hero and header).
 */
export function PricingPlans(props: { id: string; heading: ReactNode; primary?: boolean }) {
  return (
    <div className="group grid max-w-[55rem] grid-cols-[1fr_auto] items-end gap-6">
      <div className="col-start-1 row-start-1">{props.heading}</div>
      {PERIODS.map((shown) => (
        <div
          key={shown}
          id={shown === defaultInterval ? undefined : periodId(props.id, shown)}
          className={
            shown === defaultInterval
              ? 'contents group-has-[:target]:hidden'
              : 'hidden target:contents'
          }
        >
          <nav
            aria-label={`${BILLING_PERIOD_LABEL}: ${intervals[shown].label}`}
            className={cn(tabsListClass, 'col-start-2 row-start-1')}
          >
            {PERIODS.map((period) => (
              <a
                key={period}
                href={`#${period === defaultInterval ? props.id : periodId(props.id, period)}`}
                data-state={period === shown ? 'active' : 'inactive'}
                aria-current={period === shown ? 'true' : undefined}
                className={tabsTriggerClass}
              >
                {intervals[period].label}
              </a>
            ))}
          </nav>
          <div className="col-span-2 grid gap-4 sm:grid-cols-2">
            <Plan title="Free">
              <Price amount={formatUsd(0)} unit="for hunters, no account" />
              <Ticks items={FREE_TICKS} />
              <LinkButton link={GET_THE_APP} variant="outline" className="mt-auto w-full" />
            </Plan>
            <Plan title="Club">
              <Price {...clubPrice(shown)} />
              {intervals[shown].badge ? (
                <Badge className="-mt-2">{intervals[shown].badge}</Badge>
              ) : null}
              <Ticks items={CLUB_TICKS} />
              <div className="mt-auto grid gap-2">
                <LinkButton
                  link={START_A_CLUB}
                  variant={props.primary ? 'default' : 'solid'}
                  className="w-full"
                />
                <p className="text-small text-muted-foreground">{intervals[shown].trial}</p>
              </div>
            </Plan>
          </div>
        </div>
      ))}
    </div>
  );
}
