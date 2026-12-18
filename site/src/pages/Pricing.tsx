import {
  CLUB_LAPSE,
  CLUB_PRICING,
  FREE_PARTY_MAX_MEMBERS,
  LEGAL_DOCS,
  PROPERTIES_PER_CLUB_MAX,
  RADIO_IS_FREE,
  REFUND_POLICY,
  ASK_FOR_A_HAND,
} from '@huntclub/shared';
import { CompareTable, type PlanValue } from '../compare';
import { SIGN_UP_FORMS } from '../signUps';
import { CONDITIONS, WHAT_YOU_NEED, WHAT_YOU_NEED_ROWS } from '../features';
import { SignUpBand } from '../forms/SignUpBand';
import { Band, MARGIN, PageHead, type QuestionItem, Questions, Rows, SectionHead } from '../layout';
import { CLUB_LIST_LEDE } from './clubsCopy';
import { PricingPlans } from '../plans';
import { PAGE_PATHS } from '../routes';

const { intervals } = CLUB_PRICING;

export interface ComparisonRow {
  readonly feature: string;
  readonly free: PlanValue;
  readonly club: PlanValue;
}

const party = `Party of ${FREE_PARTY_MAX_MEMBERS}`;
const wholeClub = 'Whole club';

/** Free and Club, from docs/SPEC.md "Free vs Club" (real rows only), in two groups. */
export const COMPARISON: readonly { group: string; rows: readonly ComparisonRow[] }[] = [
  {
    group: 'Over the radios',
    rows: [
      { feature: 'Pair a radio and see mesh status', free: 'yes', club: 'yes' },
      {
        feature: 'Live map with free USGS topo and aerial, on your phone',
        free: 'yes',
        club: 'yes',
      },
      { feature: CONDITIONS, free: 'yes', club: 'yes' },
      { feature: 'Map, chat, quick replies and direct messages', free: party, club: wholeClub },
      { feature: 'Check in at a spot or on the move', free: 'yes', club: 'yes' },
      { feature: ASK_FOR_A_HAND, free: 'Your party', club: wholeClub },
      { feature: 'Overdue alert after sunset', free: 'Your party', club: wholeClub },
      { feature: 'Log a harvest (private unless you share it)', free: 'yes', club: 'yes' },
    ],
  },
  {
    group: 'For the club',
    rows: [
      {
        feature: `Up to ${PROPERTIES_PER_CLUB_MAX} club properties, with named zones and shared stands`,
        free: 'no',
        club: 'yes',
      },
      { feature: 'Check in at a club stand or in a club zone', free: 'no', club: 'yes' },
      { feature: 'Members, roles, invites and guest passes', free: 'no', club: 'yes' },
      { feature: 'Clubhouse board on a wall tablet', free: 'no', club: 'yes' },
      { feature: 'High-resolution offline map pack of each property', free: 'no', club: 'yes' },
      { feature: 'Harvest reports and season summaries', free: 'no', club: 'yes' },
    ],
  },
];

export const BILLING_FAQ: readonly QuestionItem[] = [
  {
    q: 'Who pays?',
    a: 'The club pays once for everyone. Members join free.',
  },
  {
    q: 'How is it billed?',
    a: `${intervals.year.price} or ${intervals.month.price} per club, by card through Stripe, after a ${CLUB_PRICING.trialDays}-day free trial.`,
  },
  {
    q: 'Can I cancel?',
    a: `Yes. ${REFUND_POLICY}`,
    link: { label: `Read the ${LEGAL_DOCS.terms.title}`, href: PAGE_PATHS.terms },
  },
  {
    q: 'Do members need accounts?',
    a: 'Club members sign in once with a code sent to their email. There is no password.',
  },
  {
    q: 'Is the radio included?',
    a: `No. ${WHAT_YOU_NEED.radio.text}`,
  },
];

/** The comparison's heading, which also names its table. */
export const COMPARED = { id: 'compared', title: 'Free and Club compared' } as const;

/** The id of the plans section (its tabs link to it). */
export const PLANS_ID = 'plans';

/** Free and Club side by side, under its heading in the margin column. */
function Compared() {
  return (
    <Band wrapClassName={MARGIN.grid}>
      <SectionHead id={COMPARED.id} title={COMPARED.title} className={MARGIN.head} />
      <div className={MARGIN.body}>
        <CompareTable
          labelledBy={COMPARED.id}
          first="Feature"
          columns={['Free', 'Club']}
          columnWidth="w-24 sm:w-36"
          className="mt-6 lg:mt-0"
          groups={COMPARISON.map((part) => ({
            group: part.group,
            rows: part.rows.map((row) => ({
              feature: row.feature,
              values: [row.free, row.club],
            })),
          }))}
        />
      </div>
    </Band>
  );
}

export function Pricing() {
  return (
    <>
      <PageHead
        title="Free in the field. One price for the whole club."
        lede={`${RADIO_IS_FREE} A club pays for the shared setup and the admin tools, and its members pay nothing.`}
      />

      <Band id={PLANS_ID}>
        <PricingPlans id={PLANS_ID} primary heading={<h2 className="text-headline">Plans</h2>} />
      </Band>

      <Compared />

      {/* Halfway down, the clubs page's early access form (launch order S9); the Club plan above
          already says billing is not open. */}
      <SignUpBand {...SIGN_UP_FORMS.middle} source="pricing" lede={CLUB_LIST_LEDE} />

      <Band wrapClassName="grid items-start gap-12 lg:grid-cols-2">
        <div className="grid gap-6">
          <SectionHead title="If a club stops paying" lede={CLUB_LAPSE} />
          <div className="grid gap-3">
            <SectionHead title="What you need" />
            <Rows rows={WHAT_YOU_NEED_ROWS} />
          </div>
        </div>
        <div>
          <h2 className="mb-4 text-headline">Billing questions</h2>
          <Questions items={BILLING_FAQ} />
        </div>
      </Band>
    </>
  );
}
