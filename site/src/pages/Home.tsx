// The home page (launch order S2): the hero over the aerial with the app's map in a phone, then
// the problem, how it works, the club, free for hunters, the comparison, radios, pricing,
// privacy, the top questions and the beta list, in that order (HOME_SECTIONS). Its words:
// homeCopy.ts.
import { LEGAL_DOCS } from '@huntclub/shared';
import { cn } from '@huntclub/ui/lib/utils';
import type { ReactNode } from 'react';
import { CompareTable } from '../compare';
import { FAQ_PREVIEW, WHICH_RADIO } from '../faq';
import { WHAT_YOU_NEED } from '../features';
import { BETA_LIST_LEDE, WAITLIST_FORM_LABEL, WaitlistForm } from '../forms/WaitlistForm';
import {
  Band,
  MARGIN,
  Picture,
  Questions,
  Rows,
  SectionHead,
  SHOT_FRAME,
  StandaloneLink,
  Steps,
  WallTablet,
} from '../layout';
import { PricingPlans } from '../plans';
import { SEE_CLUBS } from '../links';
import { HOME_SECTIONS, PAGE_PATHS } from '../routes';
import { BOARD_CAPTION, ONE_PRICE_LINE } from './clubsCopy';
import {
  type Captioned,
  COMPARE,
  FOR_CLUBS,
  FREE_FOR_HUNTERS,
  HOW_IT_WORKS,
  PRIVACY,
  PROBLEMS,
  RADIOS,
} from './homeCopy';
import { Hero } from './HomeHero';

/**
 * A section laid out like a page of a field guide (MARGIN): its heading, lede and any links in the
 * margin column, the content beside it. `id` is the section's (HOME_SECTIONS); its heading's id
 * follows from it.
 */
function MarginBand(props: {
  id: string;
  title: string;
  lede?: ReactNode;
  /** Under the heading in the margin column (a price, a link). */
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Band id={props.id} wrapClassName={MARGIN.grid}>
      <div className={cn('mb-8 grid gap-4 lg:mb-0', MARGIN.head)}>
        <SectionHead id={headingId(props.id)} title={props.title} lede={props.lede} />
        {props.aside}
      </div>
      <div className={MARGIN.body}>{props.children}</div>
    </Band>
  );
}

/** A section's heading id: its own id and "-title". */
const headingId = (id: string) => `${id}-title`;

/** A capture in its frame, with its one line under it. */
function CapturedShot(props: Captioned & { className?: string }) {
  return (
    <figure className={cn('grid content-start gap-3', props.className)}>
      <div className={SHOT_FRAME}>
        <Picture shot={props.shot} className="h-auto w-full" />
      </div>
      <figcaption className="text-muted-foreground">{props.text}</figcaption>
    </figure>
  );
}

/** What goes wrong today: three lines, side by side between hairlines on a wider screen. */
function Problems() {
  return (
    <Band id={HOME_SECTIONS.problems}>
      <SectionHead title={PROBLEMS.title} />
      <ul className="mt-8 grid border-t border-border sm:grid-cols-3">
        {PROBLEMS.items.map((item, i) => (
          <li
            key={item.title}
            className={cn(
              'grid content-start gap-2 border-b border-border py-6 sm:border-b-0',
              i > 0 && 'sm:border-l sm:pl-6',
              i < PROBLEMS.items.length - 1 && 'sm:pr-6',
            )}
          >
            <h3 className="text-title text-balance">{item.title}</h3>
            <p className="text-muted-foreground">{item.text}</p>
          </li>
        ))}
      </ul>
    </Band>
  );
}

/** The club: the board on the clubhouse wall, the one price, and the admin in a browser. */
function ForClubs() {
  return (
    <MarginBand
      id={HOME_SECTIONS.clubs}
      title={FOR_CLUBS.title}
      lede={FOR_CLUBS.lede}
      aside={
        <>
          <p className="text-title">{ONE_PRICE_LINE}</p>
          <StandaloneLink href={SEE_CLUBS.href} className="w-fit">
            {SEE_CLUBS.label}
          </StandaloneLink>
        </>
      }
    >
      <WallTablet />
      <p className="mt-4 max-w-measure text-muted-foreground">{BOARD_CAPTION}</p>
      <CapturedShot {...FOR_CLUBS.admin} className="mt-10" />
    </MarginBand>
  );
}

/** What is free: the three facts, and two captures side by side. */
function FreeForHunters() {
  return (
    <MarginBand id={HOME_SECTIONS.free} title={FREE_FOR_HUNTERS.title} lede={FREE_FOR_HUNTERS.lede}>
      <Rows rows={FREE_FOR_HUNTERS.rows} />
      <div className="mt-8 grid items-start gap-6 sm:grid-cols-2">
        {FREE_FOR_HUNTERS.shots.map((item) => (
          <CapturedShot key={item.text} {...item} />
        ))}
      </div>
    </MarginBand>
  );
}

/** The radios: the price range, what a hunter needs, and "Which radio?". */
function Radios() {
  return (
    <MarginBand id={HOME_SECTIONS.radios} title={RADIOS.title}>
      <div className="grid max-w-measure gap-4">
        <p className="text-lede">{RADIOS.text}</p>
        <p className="text-muted-foreground">
          {WHAT_YOU_NEED.radio.text} {RADIOS.more}
        </p>
        <StandaloneLink href={WHICH_RADIO.href} className="w-fit">
          {WHICH_RADIO.label}
        </StandaloneLink>
      </div>
    </MarginBand>
  );
}

/** Privacy in plain words, beside the app saying nobody can see you yet. */
function Privacy() {
  return (
    <MarginBand
      id={HOME_SECTIONS.privacy}
      title={PRIVACY.title}
      aside={
        <StandaloneLink href={PAGE_PATHS.privacy} className="w-fit">
          Read the {LEGAL_DOCS.privacy.title}
        </StandaloneLink>
      }
    >
      <div className="grid items-start gap-8 sm:grid-cols-[1fr_auto]">
        <Rows rows={PRIVACY.rows} />
        <CapturedShot {...PRIVACY.shot} className="max-w-phone" />
      </div>
    </MarginBand>
  );
}

/** The top questions, and the way to all of them. */
function TopQuestions() {
  return (
    <MarginBand id={HOME_SECTIONS.questions} title="Questions">
      <div className="max-w-table">
        <Questions items={FAQ_PREVIEW} />
        <StandaloneLink href={PAGE_PATHS.faq} className="mt-4">
          All questions
        </StandaloneLink>
      </div>
    </MarginBand>
  );
}

export function Home() {
  return (
    <>
      <Hero />
      <Problems />
      <Band id={HOME_SECTIONS.howItWorks}>
        <SectionHead title={HOW_IT_WORKS.title} lede={HOW_IT_WORKS.lede} />
        <Steps steps={HOW_IT_WORKS.steps} />
      </Band>
      <ForClubs />
      <FreeForHunters />
      <MarginBand id={HOME_SECTIONS.compare} title={COMPARE.title} lede={COMPARE.lede}>
        <CompareTable
          labelledBy={headingId(HOME_SECTIONS.compare)}
          first={COMPARE.first}
          columns={COMPARE.columns}
          groups={COMPARE.groups}
          stack
        />
      </MarginBand>
      <Radios />
      <Band id={HOME_SECTIONS.pricing}>
        <PricingPlans
          id={HOME_SECTIONS.pricing}
          heading={<h2 className="text-headline">Pricing</h2>}
        />
      </Band>
      <Privacy />
      <TopQuestions />
      <Band id={HOME_SECTIONS.beta} wrapClassName="grid items-start gap-8 lg:grid-cols-2 lg:gap-12">
        <SectionHead title={WAITLIST_FORM_LABEL} lede={BETA_LIST_LEDE} />
        <WaitlistForm variant="full" place="home" />
      </Band>
    </>
  );
}
