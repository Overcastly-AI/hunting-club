// /clubs: the page that sells the club plan (launch order S4). The clubhouse board on a wall
// tablet leads, then before and after, the questions a club asks at dawn, the real captures of
// stands, roster and harvests, the club's early access form halfway down and again at the end,
// and the one price. Only what the app does today (docs/SPEC.md "Free vs Club").
import {
  CLUB_GROUND,
  CLUB_PRICING,
  LOCATION_POLICY_HINTS,
  LOCATION_POLICY_LABELS,
  LOCATION_SHARING_TITLE,
} from '@huntclub/shared';
import { WAITLIST_ROLES } from '@huntclub/shared/siteForms';
import { cn } from '@huntclub/ui/lib/utils';
import type { ReactNode } from 'react';
import { SIGN_UP_FORMS } from '../clubs';
import { CLUB_FAQ } from '../faq';
import { WaitlistForm } from '../forms/WaitlistForm';
import { type Shot, SHOTS } from '../images';
import {
  Actions,
  Band,
  Cta,
  LinkButton,
  Picture,
  Questions,
  Rows,
  SectionHead,
  SHOT_FRAME,
  Steps,
} from '../layout';
import { PAGE_PATHS } from '../routes';

const { exact: EXACT, zone: ZONE_ONLY } = LOCATION_POLICY_LABELS;
const { intervals, trialDays } = CLUB_PRICING;

const SEE_PRICING = { label: 'See club pricing', href: PAGE_PATHS.pricing };

const H1 = 'Retire the paper sign-in sheet.';

const LEDE =
  'See who is in which stand, who is overdue and where the club hunts, even with no cell service. The radios carry it, so it works where your phones have no bars.';

/** The price, said plainly (order S4, word for word), from the one pricing source. */
export const ONE_PRICE_LINE = `One price for the whole club: ${intervals.year.amount} a year. Members pay nothing.`;

/** Before and after (order S4, word for word). */
export const BEFORE_AFTER = [
  { label: 'Before', text: 'A paper sheet at the gate, a group text, and a headcount at dark.' },
  {
    label: 'After',
    text: 'The board shows who is in which stand and who is overdue, even with no bars.',
  },
] as const;

/** The questions every club asks at dawn, each with how the app answers it. */
export const QUESTIONS = [
  {
    title: 'Who is in the north stand?',
    text: 'A stand shows occupied when a member checks in at it, with their name, on every phone and on the board, so you can see it is taken before you walk in.',
  },
  {
    title: 'Who is not back yet?',
    text: 'If a member has not checked out by sunset plus the club’s grace time, the whole club and the board get an overdue alert.',
  },
  {
    title: 'Where is the club hunting today?',
    text: 'Everyone checked in is on the map: at a stand, in a zone, at a spot or on the move. When they check out, they drop off the map.',
  },
  {
    title: 'Where is the property line?',
    text: 'The admin draws each property line once, and it is on every member’s map, offline.',
  },
];

const STEPS = [
  {
    title: 'Create the club',
    text: 'Sign in on the web with a code sent to your email, name the club and draw its properties, zones and stands.',
  },
  {
    title: 'Invite by link or QR code',
    text: 'Members open the invite in the app. The app sets up their radio for the club, with no channels or settings to learn.',
  },
  {
    title: 'Hunt',
    text: 'Members check in at a stand, in a zone, at a spot or on the move, and everyone sees the shared map.',
  },
];

/** The captures that show the club plan, each beside what it does for the club. */
export const SHOWCASE: readonly {
  id: string;
  title: string;
  text: readonly string[];
  shot: Shot;
}[] = [
  {
    id: 'stands',
    title: 'Stands that show open or taken',
    text: [
      'Check In lists the club’s stands nearest first. An open stand says so; a taken one names the hunter in it, so members can pick another before they set out.',
      'Not hunting a stand? Members check in in a zone, at a spot such as a field edge or a portable stand, or on the move while they still-hunt. Stands are optional.',
    ],
    shot: SHOTS.featureCheckIn,
  },
  {
    id: 'roster',
    title: 'The roster, invites and guest passes',
    text: [
      'Admins, members and guests in one list, with each member’s radio. Invite by link or QR code from the club admin or the app.',
      'A guest pass ends on the date you set, so a visiting hunter’s access ends with it and nobody has to remember to remove them.',
    ],
    shot: SHOTS.featureRoster,
  },
  {
    id: 'harvests',
    title: 'Harvests the club can count',
    text: [
      'Members log a harvest in a few taps, private by default. When they share it with the club, it goes into the club’s harvest reports.',
      'Admins see the season summary and export it as a CSV file for the club’s records or the annual meeting.',
    ],
    shot: SHOTS.featureHarvests,
  },
];

/** What else a club gets: one line each. */
export const FEATURES = [
  {
    title: 'Properties, zones and stands',
    text: `Draw ${CLUB_GROUND} like "North 40", and the stands, which show open or occupied.`,
  },
  {
    title: LOCATION_SHARING_TITLE,
    text: `The admin chooses ${EXACT} or ${ZONE_ONLY}. Under ${ZONE_ONLY}: ${LOCATION_POLICY_HINTS.zone}`,
  },
  {
    title: 'Offline map pack',
    text: 'A high-resolution offline map of each property, downloaded to every member’s phone.',
  },
  {
    title: 'Whole-club chat',
    text: 'One chat for the whole club over the radio, plus quick replies, direct messages and smaller parties.',
  },
  {
    title: 'Safety for the whole club',
    text: 'Ask for a Hand and overdue alerts go to the whole club and the board.',
  },
  {
    title: 'Safety is never behind the plan',
    text: 'If the club stops paying, the radio map, chat, Ask for a Hand and overdue alerts keep working. Only the shared setup, the board and the admin tools pause until the club renews.',
  },
];

/** The clubhouse board in a wall tablet's bezel: the page's one memorable picture. */
function WallTablet() {
  return (
    <figure className="mt-10 max-w-wide rounded-board border border-hud-border bg-card p-2.5 shadow-lg sm:mt-12 sm:rounded-[calc(var(--radius-board)+var(--spacing)*2)] sm:p-4">
      <Picture
        shot={SHOTS.featureBoard}
        priority
        className="h-auto w-full rounded-[calc(var(--radius-board)-var(--spacing)*2)]"
      />
    </figure>
  );
}

/**
 * The early access form for clubs, "Club admin or president" already chosen, under a heading that
 * is the form's own name.
 */
function ClubSignUp(props: { place: string; label: string; lede: ReactNode }) {
  return (
    <Band wrapClassName="grid items-start gap-8 lg:grid-cols-2 lg:gap-12">
      <SectionHead title={props.label} lede={props.lede} />
      <WaitlistForm variant="full" role="club_admin" place={props.place} label={props.label} />
    </Band>
  );
}

/** Early access, in plain words: club billing is not open yet. */
const EARLY_ACCESS = `Club billing is not open yet. Leave your email, with "${WAITLIST_ROLES.club_admin}" chosen, and we'll tell you when your club can start its ${trialDays}-day free trial.`;

export function Clubs() {
  return (
    <>
      <Band>
        <div className="grid max-w-head gap-4">
          <h1 className="text-display text-balance">{H1}</h1>
          <p className="max-w-measure text-lede text-muted-foreground">{LEDE}</p>
          <Actions className="mt-2">
            <Cta to="club" />
            <LinkButton link={SEE_PRICING} variant="outline" />
          </Actions>
        </div>
        <WallTablet />
        <p className="mt-4 max-w-measure text-muted-foreground">
          The clubhouse board on a tablet on the clubhouse wall: who is out now and where, since
          when, the open stands, sunrise and sunset. Members check in on their phones, and the board
          updates as they do.
        </p>
      </Band>

      <Band>
        <SectionHead title="Before and after" />
        <dl className="mt-8 grid border-t border-border lg:grid-cols-2">
          {BEFORE_AFTER.map((item, i) => (
            <div
              key={item.label}
              className={cn(
                'grid gap-2 py-6',
                i === 0 ? 'border-b border-border lg:border-r lg:border-b-0 lg:pr-12' : 'lg:pl-12',
              )}
            >
              <dt className={cn('text-title', i === 0 && 'text-muted-foreground')}>{item.label}</dt>
              <dd className={cn('text-lede', i === 0 && 'text-muted-foreground')}>{item.text}</dd>
            </div>
          ))}
        </dl>
      </Band>

      <Band wrapClassName="grid items-start gap-8 lg:grid-cols-2 lg:gap-12">
        <SectionHead
          title="The questions every club asks at dawn"
          lede="The app answers them on one shared map, over the radio."
        />
        <Rows rows={QUESTIONS} />
      </Band>

      {SHOWCASE.slice(0, 1).map((item) => (
        <ShowcaseBand key={item.id} item={item} flip={false} />
      ))}

      <ClubSignUp {...SIGN_UP_FORMS.middle} lede={EARLY_ACCESS} />

      {SHOWCASE.slice(1).map((item, i) => (
        <ShowcaseBand key={item.id} item={item} flip={i % 2 === 0} />
      ))}

      <Band>
        <SectionHead title="Set up in three steps" />
        <Steps steps={STEPS} />
      </Band>

      <Band>
        <SectionHead title="Everything else a club gets" />
        <Rows rows={FEATURES} columns className="mt-8" />
      </Band>

      <Band>
        <div className="grid max-w-section gap-4">
          <SectionHead title={ONE_PRICE_LINE} />
          <p>
            Or pay monthly: {intervals.month.price}. Every member, guest and admin is covered by the
            club’s plan, and hunters outside a club use the app free.
          </p>
          <p className="text-small text-muted-foreground">{CLUB_PRICING.terms}</p>
          <Actions>
            <Cta to="club" variant="solid" />
            <LinkButton link={SEE_PRICING} variant="outline" />
          </Actions>
        </div>
      </Band>

      <Band>
        <div className="max-w-table">
          <h2 className="mb-4 text-headline">Questions clubs ask</h2>
          <Questions items={CLUB_FAQ} />
        </div>
      </Band>

      <ClubSignUp
        {...SIGN_UP_FORMS.bottom}
        lede="Leave the email of the club’s admin or president. We'll write when the beta opens and when the app is in the App Store."
      />
    </>
  );
}

/** A capture beside its words; `flip` puts the capture first on a wide screen. */
function ShowcaseBand(props: { item: (typeof SHOWCASE)[number]; flip: boolean }) {
  const { item, flip } = props;
  return (
    <Band id={item.id} wrapClassName="grid items-center gap-8 lg:grid-cols-2 lg:gap-16">
      <div className={cn('grid max-w-section gap-4', flip && 'lg:order-2')}>
        <h2 className="text-headline text-balance">{item.title}</h2>
        {item.text.map((line) => (
          <p key={line} className="text-muted-foreground">
            {line}
          </p>
        ))}
      </div>
      <div className={cn(SHOT_FRAME, item.shot.phone && 'max-w-phone justify-self-center')}>
        <Picture shot={item.shot} className="h-auto w-full" />
      </div>
    </Band>
  );
}
