import {
  CLUB_GROUND,
  CLUB_PRICING,
  LOCATION_POLICY_HINTS,
  LOCATION_POLICY_LABELS,
  LOCATION_SHARING_TITLE,
} from '@huntclub/shared';
import { Actions, Band, LinkButton, PageHead, Rows, SectionHead, Steps } from '../layout';
import { CLUB_PRICE_LINE, PAGE_PATHS, START_A_CLUB } from '../routes';

const { exact: EXACT, zone: ZONE_ONLY } = LOCATION_POLICY_LABELS;

const SEE_PRICING = { label: 'See club pricing', href: PAGE_PATHS.pricing };

export const QUESTIONS = [
  'Who is in the north stand?',
  'Who is not back yet?',
  'Where is the club hunting today?',
  'Where is the property line?',
];

const STEPS = [
  {
    title: 'Create the club',
    text: 'Sign in on the web with a code sent to your email, name the club and draw its properties, zones and stands.',
  },
  {
    title: 'Invite by link or QR code',
    text: 'Members open the invite in the app. The app sets up their radio for the club.',
  },
  {
    title: 'Hunt',
    text: 'Members check in at a stand, in a zone, at a spot or on the move, and everyone sees the shared map.',
  },
];

const FEATURES = [
  {
    title: 'Clubhouse board',
    text: 'A tablet on the clubhouse wall shows who is in which stand and who is overdue. It replaces the paper sign-in sheet.',
  },
  {
    title: 'Properties, zones and stands',
    text: `Draw ${CLUB_GROUND} like "North 40", and the stands, which show open or occupied.`,
  },
  {
    title: LOCATION_SHARING_TITLE,
    text: `The admin chooses ${EXACT} or ${ZONE_ONLY}. Under ${ZONE_ONLY}: ${LOCATION_POLICY_HINTS.zone}`,
  },
  {
    title: 'Roster and roles',
    text: 'Admins, members and guests. Guest passes expire on their own.',
  },
  {
    title: 'Offline map pack',
    text: 'A high-resolution offline map of each property, downloaded to every member’s phone.',
  },
  {
    title: 'Safety for the whole club',
    text: 'Ask for a Hand and overdue alerts go to the whole club and the board.',
  },
  {
    title: 'Harvest reports',
    text: 'Season summaries from the harvests members share with the club, with CSV export.',
  },
];

export function Clubs() {
  return (
    <>
      <PageHead
        title="Retire the paper sign-in sheet."
        lede="See who is in which stand, who is overdue and where the club hunts, even with no cell service."
      >
        <LinkButton link={START_A_CLUB} />
        <LinkButton link={SEE_PRICING} variant="outline" />
      </PageHead>

      <Band wrapClassName="grid items-start gap-8 lg:grid-cols-2 lg:gap-12">
        <SectionHead
          title="The questions every club asks at dawn"
          lede="The app answers them on one shared map, over the radio."
        />
        <Rows rows={QUESTIONS.map((q) => ({ title: q }))} />
      </Band>

      <Band>
        <SectionHead title="Set up in three steps" />
        <Steps steps={STEPS} />
      </Band>

      <Band>
        <SectionHead title="What a club gets" />
        <Rows rows={FEATURES} columns className="mt-8" />
      </Band>

      <Band>
        <div className="grid max-w-[40rem] gap-4">
          <SectionHead
            title="One price for the whole club"
            lede={`One price per club: ${CLUB_PRICE_LINE}, with a ${CLUB_PRICING.trialDays}-day free trial. Members join free.`}
          />
          <Actions>
            <LinkButton link={START_A_CLUB} variant="secondary" />
            <LinkButton link={SEE_PRICING} variant="outline" />
          </Actions>
          <p className="text-small text-muted-foreground">{CLUB_PRICING.terms}</p>
        </div>
      </Band>
    </>
  );
}
