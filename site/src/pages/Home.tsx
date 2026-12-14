import {
  CLUB_PRICING,
  FREE_PARTY_MAX_MEMBERS,
  FRESHNESS_THRESHOLDS_MS,
  MINUTE_MS,
  whileClubBillingOpen,
} from '@huntclub/shared';
import { Card } from '@huntclub/ui/components/card';
import { cn } from '@huntclub/ui/lib/utils';
import { Radio, Smartphone, Users } from 'lucide-react';
import { FAQ_PREVIEW } from '../faq';
import { HERO_AERIAL, type Shot, SHOTS } from '../images';
import {
  Actions,
  Band,
  Cta,
  LinkButton,
  MARGIN,
  Picture,
  Questions,
  SectionHead,
  StandaloneLink,
  Steps,
  Wrap,
} from '../layout';
import { PricingPlans } from '../plans';
import { HOME_SECTIONS, PAGE_PATHS } from '../routes';

/** The hero's three facts under the buttons, each with its icon. */
export const HERO_PROOF = [
  { icon: Users, text: `Free for parties of up to ${FREE_PARTY_MAX_MEMBERS}` },
  { icon: Radio, text: 'Stock Meshtastic radios' },
  { icon: Smartphone, text: 'For iPhone' },
] as const;

const minutes = (ms: number) => ms / MINUTE_MS;

/** The bento: four real captures, each with one sentence (spans 4 + 2, then 2 + 4). */
export const TILES: readonly {
  shot: Shot;
  title: string;
  text: string;
  wide: boolean;
  /** Which part of the capture a narrower tile keeps. */
  focus?: string;
}[] = [
  {
    shot: SHOTS.party,
    title: 'Your party, live',
    text: `A solid ring means their radio was heard in the last ${minutes(FRESHNESS_THRESHOLDS_MS.fresh)} minutes. A broken ring means it has been longer, and the label says how long.`,
    wide: true,
    focus: 'object-[30%_50%]',
  },
  {
    shot: SHOTS.checkIn,
    title: 'Check in, at a stand or not',
    text: 'Your location is shared only while you are checked in.',
    wide: false,
    focus: 'object-bottom',
  },
  {
    shot: SHOTS.offline,
    title: 'Works offline',
    text: 'Save the map to your phone before you go.',
    wide: false,
    focus: 'object-top',
  },
  {
    shot: SHOTS.admin,
    title: 'Run the club from a browser',
    text: `Properties, zones, stands, the roster and invites. ${whileClubBillingOpen(`Start with a ${CLUB_PRICING.trialDays}-day free trial.`)}`,
    wide: true,
    focus: 'object-left-top',
  },
];

export const STEPS = [
  {
    title: 'Pair a radio',
    text: 'Any radio with GPS that runs stock Meshtastic firmware. The app sets it up over Bluetooth.',
  },
  {
    title: 'Scan your party’s QR code',
    text: `Up to ${FREE_PARTY_MAX_MEMBERS} of you on the same map and chat. No channels or radio settings to learn.`,
  },
  {
    title: 'Check in',
    text: 'At a stand, right where you are, or on the move. Your location is shared only while you are checked in.',
  },
] as const;

/** The example property from the air, behind the hero (decorative). */
function Aerial() {
  return (
    <picture>
      <source type="image/avif" srcSet={HERO_AERIAL.avif} />
      <img
        src={HERO_AERIAL.webp}
        width={HERO_AERIAL.width}
        height={HERO_AERIAL.height}
        alt=""
        decoding="async"
        className="absolute inset-x-0 bottom-0 h-[27.5rem] w-full object-cover object-[58%_46%] lg:top-0 lg:h-full"
      />
    </picture>
  );
}

/** The hero's pitch: the headline, the lede, the two actions and the proof points. */
function HeroPitch() {
  return (
    <div className="grid max-w-section gap-5 lg:gap-6">
      <h1 className="text-display text-balance">
        See where everyone is hunting, with no cell service
      </h1>
      <p className="max-w-dialog text-lede text-muted-foreground">
        Your phone pairs with a small radio. The radios carry your party’s positions, texts and
        check-ins across the property, so the map stays live where your phone has no bars.
      </p>
      <Actions>
        <Cta to="beta" className="h-11 px-5" />
        <LinkButton
          link={{ label: 'Set up your club', href: PAGE_PATHS.clubs }}
          variant="outline"
          className="h-11 px-5"
        />
      </Actions>
      <ul className="flex flex-wrap gap-x-4 gap-y-2 text-label text-muted-foreground">
        {HERO_PROOF.map(({ icon: Icon, text }) => (
          <li key={text} className="flex items-center gap-1.5">
            <Icon aria-hidden="true" className="size-4 shrink-0" />
            {text}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The app's real map at peek, in a phone frame. */
function HeroPhone() {
  return (
    <div className="relative mt-10 h-[25rem] lg:absolute lg:top-16 lg:right-6 lg:mt-0 lg:h-auto min-[75rem]:right-24">
      <figure className="mx-auto h-[37.875rem] w-70 rounded-t-device border border-hud-border bg-card p-2 shadow-lg lg:h-[43.25rem] lg:w-80 lg:rounded-device">
        <Picture
          shot={SHOTS.heroApp}
          priority
          className="size-full rounded-[calc(var(--radius-device)-var(--spacing)*2)] object-cover object-top"
        />
      </figure>
    </div>
  );
}

/**
 * The hero: the pitch on the left of the aerial, a scrim fading it in from the page, and the
 * app's real map at peek in a phone frame on the right. On a phone the pitch comes first and
 * the phone rises from an aerial strip, cropped by the hero's bottom edge.
 */
function Hero() {
  return (
    <section className="relative overflow-hidden border-b border-border lg:h-[46.5rem]">
      <Aerial />
      <div
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 h-[27.5rem] bg-linear-to-b from-background from-0% to-background/0 to-45% lg:hidden"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 hidden bg-linear-to-r from-background from-38% via-background/70 via-55% to-background/10 lg:block"
      />
      <Wrap className="relative pt-8 lg:flex lg:h-full lg:items-center lg:pt-0">
        <HeroPitch />
        <HeroPhone />
      </Wrap>
    </section>
  );
}

/** "One map for all the club's ground": a tile per thing the map shows. */
function MapTiles() {
  return (
    <Band>
      <SectionHead
        title="One map for all the club’s ground"
        lede="Every property, zone and stand on every member’s phone, and who is out right now."
      />
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
        {TILES.map((tile) => (
          <Card
            key={tile.title}
            className={cn(
              'gap-0 overflow-hidden py-0',
              tile.wide ? 'lg:col-span-4' : 'lg:col-span-2',
            )}
          >
            <Picture
              shot={tile.shot}
              className={cn('h-[13.75rem] w-full border-b border-border object-cover', tile.focus)}
            />
            <div className="grid gap-1 p-4">
              <h3 className="text-title">{tile.title}</h3>
              <p className="text-muted-foreground">{tile.text}</p>
            </div>
          </Card>
        ))}
      </div>
    </Band>
  );
}

export function Home() {
  return (
    <>
      <Hero />

      <MapTiles />

      <Band>
        <SectionHead title="Set up in a few minutes" />
        <Steps steps={STEPS} />
      </Band>

      <Band id={HOME_SECTIONS.pricing}>
        <PricingPlans
          id={HOME_SECTIONS.pricing}
          heading={<h2 className="text-headline">Pricing</h2>}
        />
      </Band>

      <Band wrapClassName={MARGIN.grid}>
        <h2 className={cn('mb-4 text-headline lg:mb-0', MARGIN.head)}>Questions</h2>
        <div className={cn('max-w-table', MARGIN.body)}>
          <Questions items={FAQ_PREVIEW} />
          <StandaloneLink href={PAGE_PATHS.faq} className="mt-4">
            All questions
          </StandaloneLink>
        </div>
      </Band>
    </>
  );
}
