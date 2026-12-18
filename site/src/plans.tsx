// Free and Club, side by side, drawn once, with the club's billing period switched by tabs that
// need no script: radios, the default period checked, each period's price shown while its radio
// is. One source for the home page's pricing band and the /pricing page.
import {
  type BillingInterval,
  CLUB_BILLING,
  CLUB_PRICING,
  FREE_PARTY_MAX_MEMBERS,
  formatUsd,
} from '@huntclub/shared';
import { Badge } from '@huntclub/ui/components/badge';
import { Card } from '@huntclub/ui/components/card';
import { tabsListClass, tabsRadioClass, tabsRadioTriggerClass } from '@huntclub/ui/components/tabs';
import { cn } from '@huntclub/ui/lib/utils';
import type { ReactNode } from 'react';
import { Cta, Ticks } from './layout';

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
  'Properties, zones and stands on every member’s map',
  'A roster, invites and guest passes',
  'A clubhouse board that replaces the paper sign-in sheet',
] as const;

/** "$100" and "per year, per club": the amount set large, its unit muted. */
export const clubPrice = (interval: BillingInterval) => ({
  amount: intervals[interval].amount,
  unit: `per ${interval}, per club`,
});

function Price(props: { amount: string; unit: string }) {
  return (
    <p className="flex flex-wrap items-baseline gap-x-2 text-price tabular-nums">
      {props.amount}
      <span className="text-body text-muted-foreground">{props.unit}</span>
    </p>
  );
}

function TrialLine(props: { children: ReactNode }) {
  return <p className="text-small text-muted-foreground">{props.children}</p>;
}

function Plan(props: { title: string; children: ReactNode }) {
  return (
    <Card className="gap-4 p-6">
      <h3 className="text-title">{props.title}</h3>
      {props.children}
    </Card>
  );
}

/** The tab row's name: the club's billing period, a radio group. */
export const BILLING_PERIOD_LABEL = 'Club billing period';

/** The period radios' name: one group per plans section. */
export const periodName = (id: string) => `${id}-period`;

/**
 * Each period's club price shows while its radio is checked, so the plans are drawn once (launch
 * order S3: no second copy of the cards in the HTML) and switch with no script. Whole class names,
 * as Tailwind reads them from the source; typed per period, so a new period needs its own.
 */
export const SHOWN_WHILE_CHECKED: Record<BillingInterval, string> = {
  year: 'hidden group-has-[[data-period=year]:checked]:grid',
  month: 'hidden group-has-[[data-period=month]:checked]:grid',
};

/** The plans' billing period, as radios styled like tabs (CSS shows the period's prices). */
function PeriodToggle(props: { id: string }) {
  return (
    <fieldset
      className={cn(
        tabsListClass,
        'col-start-2 row-start-1 m-0 border-0 lg:col-span-4 lg:col-start-1 lg:row-start-2 lg:justify-self-start',
      )}
    >
      <legend className="sr-only">{BILLING_PERIOD_LABEL}</legend>
      {PERIODS.map((period) => (
        // Each radio and its label in a wrapper of their own, so the label's `peer` is its radio.
        <span key={period} className="contents">
          <input
            type="radio"
            id={`${periodName(props.id)}-${period}`}
            name={periodName(props.id)}
            value={period}
            data-period={period}
            defaultChecked={period === defaultInterval}
            className={tabsRadioClass}
          />
          <label htmlFor={`${periodName(props.id)}-${period}`} className={tabsRadioTriggerClass}>
            {intervals[period].label}
          </label>
        </span>
      ))}
    </fieldset>
  );
}

/**
 * The two plans. `id` is the section's own id (its radios' name). `primary` makes the club's
 * button the page's one orange action; else it is the high-contrast solid button (the home
 * page's orange stays in its hero and header).
 */
export function PricingPlans(props: { id: string; heading: ReactNode; primary?: boolean }) {
  return (
    // On a desktop: the heading and the period in the margin column, the plans beside them (MARGIN).
    <div className="group grid max-w-table grid-cols-[1fr_auto] items-end gap-6 lg:max-w-none lg:grid-cols-12 lg:grid-rows-[auto_auto_1fr] lg:items-start lg:gap-x-12">
      <div className="col-start-1 row-start-1 lg:col-span-4">{props.heading}</div>
      <PeriodToggle id={props.id} />
      <div className="col-span-2 grid gap-4 sm:grid-cols-2 lg:col-span-8 lg:col-start-5 lg:row-span-3 lg:row-start-1">
        <Plan title="Free">
          <Price amount={formatUsd(0)} unit="for hunters, no account" />
          <Ticks items={FREE_TICKS} />
          <Cta to="beta" variant="outline" className="mt-auto w-full" />
        </Plan>
        <Plan title="Club">
          {PERIODS.map((period) => (
            <div key={period} className={cn('gap-2', SHOWN_WHILE_CHECKED[period])}>
              <Price {...clubPrice(period)} />
              {intervals[period].badge ? (
                <Badge className="w-fit">{intervals[period].badge}</Badge>
              ) : null}
              {CLUB_BILLING.open ? <TrialLine>{intervals[period].trial}</TrialLine> : null}
            </div>
          ))}
          {/* Until billing opens, every period says the same: once on the card, not per period. */}
          {CLUB_BILLING.open ? null : <TrialLine>{CLUB_BILLING.notOpen}</TrialLine>}
          <Ticks items={CLUB_TICKS} />
          <Cta to="club" variant={props.primary ? 'default' : 'solid'} className="mt-auto w-full" />
        </Plan>
      </div>
    </div>
  );
}
