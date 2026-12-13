import {
  CLUB_PRICING,
  FREE_PARTY_MAX_MEMBERS,
  LEGAL_DOCS,
  PROPERTIES_PER_CLUB_MAX,
  REFUND_POLICY,
  ASK_FOR_A_HAND,
} from '@huntclub/shared';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@huntclub/ui/components/table';
import { Check, Minus } from 'lucide-react';
import { CONDITIONS } from '../features';
import {
  Band,
  MARGIN,
  PageHead,
  type QuestionItem,
  Questions,
  SectionHead,
  Ticks,
} from '../layout';
import { PricingPlans } from '../plans';
import { PAGE_PATHS } from '../routes';

const { intervals } = CLUB_PRICING;

/** A cell of the plan table: a tick and "Yes", a dash and "No", or a few words. */
export type PlanValue = 'yes' | 'no' | (string & {});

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
      { feature: 'Roster, roles, invites and guest passes', free: 'no', club: 'yes' },
      { feature: 'Clubhouse board on a wall tablet', free: 'no', club: 'yes' },
      { feature: 'High-resolution offline map pack of each property', free: 'no', club: 'yes' },
      { feature: 'Harvest reports and season summaries', free: 'no', club: 'yes' },
    ],
  },
];

/** What a hunter needs besides the app. */
export const NEEDS = [
  'A phone: an iPhone.',
  'A Meshtastic radio with GPS for each hunter, sold separately.',
] as const;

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
    a: 'No. Each hunter needs a Meshtastic radio with GPS, sold separately.',
  },
];

function Value(props: { value: PlanValue }) {
  if (props.value === 'yes') {
    return (
      <span className="inline-flex items-center gap-2">
        <Check aria-hidden="true" className="size-4 shrink-0" />
        Yes
      </span>
    );
  }
  if (props.value === 'no') {
    return (
      <span className="inline-flex items-center gap-2 text-muted-foreground">
        <Minus aria-hidden="true" className="size-4 shrink-0" />
        No
      </span>
    );
  }
  return <>{props.value}</>;
}

/** Free and Club compared, feature by feature, in its groups. */
function ComparisonTable() {
  return (
    <Table className="mt-6 max-w-table table-fixed lg:mt-0">
      <caption className="sr-only">Free and Club compared</caption>
      <colgroup>
        <col />
        <col className="w-24 sm:w-36" />
        <col className="w-24 sm:w-36" />
      </colgroup>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead scope="col">Feature</TableHead>
          <TableHead scope="col">Free</TableHead>
          <TableHead scope="col">Club</TableHead>
        </TableRow>
      </TableHeader>
      {COMPARISON.map((part) => (
        <TableBody key={part.group}>
          <TableRow className="bg-muted hover:bg-muted">
            <TableHead scope="colgroup" colSpan={3} className="text-section-head">
              {part.group}
            </TableHead>
          </TableRow>
          {part.rows.map((row) => (
            <TableRow key={row.feature} className="hover:bg-transparent">
              <TableHead scope="row" className="py-3 text-body whitespace-normal text-foreground">
                {row.feature}
              </TableHead>
              <TableCell className="py-3 whitespace-normal">
                <Value value={row.free} />
              </TableCell>
              <TableCell className="py-3 whitespace-normal">
                <Value value={row.club} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      ))}
    </Table>
  );
}

/** The id of the plans section (its tabs link to it). */
export const PLANS_ID = 'plans';

export function Pricing() {
  return (
    <>
      <PageHead
        title="Free in the field. One price for the whole club."
        lede="Everything that travels over the radios is free, for good. A club pays for the shared setup and the admin tools, and its members pay nothing."
      />

      <Band id={PLANS_ID}>
        <PricingPlans id={PLANS_ID} primary heading={<h2 className="text-headline">Plans</h2>} />
      </Band>

      <Band wrapClassName={MARGIN.grid}>
        <SectionHead title="Free and Club compared" className={MARGIN.head} />
        <div className={MARGIN.body}>
          <ComparisonTable />
        </div>
      </Band>

      <Band wrapClassName="grid items-start gap-12 lg:grid-cols-2">
        <div className="grid gap-6">
          <SectionHead
            title="If a club stops paying"
            lede="The radios, the map, chat, Ask for a Hand and overdue alerts keep working. Only the club’s shared setup and admin tools pause until it renews."
          />
          <div className="grid gap-3">
            <h3 className="text-title">What you need</h3>
            <Ticks items={NEEDS} />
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
