// /about (launch order S6): why Overcastly exists (everyone home with no bars, and the paper
// sign-in sheet retired), how it is paid for as a ledger, the founder block (only with
// CONTENT_FLAGS.aboutFounder on), where to write, and the beta list at the end. Its words: about.ts.
import {
  ABOUT_HEAD,
  ABOUT_SECTIONS,
  FOUNDER,
  FUNDING,
  type LedgerLine,
  SAFETY,
  WRITE_TO_US,
} from '../about';
import { BeforeAfterList } from '../BeforeAfter';
import { CONTENT_FLAGS } from '../contentFlags';
import { featureGroup } from '../features';
import { SignUpBand } from '../forms/SignUpBand';
import { BETA_LIST_LEDE } from '../forms/WaitlistForm';
import { Band, PageHead, Rows, SectionHead, StandaloneLink } from '../layout';
import { CONTACT_US, SEE_CLUBS, SUPPORT_EMAIL_LINK } from '../links';
import { headingId, MarginBand } from '../MarginBand';
import { ABOUT_SIGN_UP } from '../signUps';
import { H1 as RETIRE_THE_SHEET } from './clubsCopy';
import { SAFETY_NOT_PAID } from './homeCopy';

const safety = featureGroup('safety');

/** Off-grid safety: the radios, Ask for a Hand and overdue alerts (features.ts), who sees you. */
export const SAFETY_ROWS = [
  SAFETY.radios,
  { title: safety.title, text: safety.summary },
  SAFETY.seen,
] as const;

/**
 * The funding ledger: each line's figure in its own column, right-aligned like an account book,
 * what it is for and one plain line beside it.
 */
function Ledger(props: { lines: readonly LedgerLine[] }) {
  return (
    <dl className="border-t border-border">
      {props.lines.map((line) => (
        <div
          key={line.title}
          className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-4 border-b border-border py-6 sm:gap-x-6 lg:grid-cols-[9rem_minmax(0,1fr)]"
        >
          <dt className="col-start-2 text-title">{line.title}</dt>
          <dd className="col-start-1 row-span-2 row-start-1 text-right text-headline tabular-nums lg:text-display">
            {line.figure}
          </dd>
          <dd className="col-start-2 mt-1 text-muted-foreground">{line.text}</dd>
        </div>
      ))}
    </dl>
  );
}

/** How it is paid for: the ledger, then the line that safety never waits on a plan. */
function Funding() {
  return (
    <MarginBand id={ABOUT_SECTIONS.funding} title={FUNDING.title} lede={FUNDING.lede}>
      <Ledger lines={FUNDING.ledger} />
      <div className="mt-8 grid max-w-measure gap-1">
        <h3 className="text-title">{SAFETY_NOT_PAID.title}</h3>
        <p className="text-muted-foreground">{SAFETY_NOT_PAID.text}</p>
      </div>
    </MarginBand>
  );
}

/** The founder block (CONTENT_FLAGS.aboutFounder): a placeholder until the owner approves it. */
function Founder() {
  return (
    <Band id={ABOUT_SECTIONS.founder}>
      <SectionHead
        id={headingId(ABOUT_SECTIONS.founder)}
        title={FOUNDER.title}
        lede={FOUNDER.text}
      />
    </Band>
  );
}

/** The one address, large, and the contact page for a message. */
function WriteToUs() {
  return (
    <Band id={ABOUT_SECTIONS.contact}>
      <SectionHead
        id={headingId(ABOUT_SECTIONS.contact)}
        title={WRITE_TO_US.title}
        lede={WRITE_TO_US.lede}
      />
      <div className="mt-6 grid justify-items-start gap-4">
        <StandaloneLink href={SUPPORT_EMAIL_LINK.href} className="text-headline break-all">
          {SUPPORT_EMAIL_LINK.label}
        </StandaloneLink>
        <StandaloneLink href={CONTACT_US.href}>{CONTACT_US.label}</StandaloneLink>
      </div>
    </Band>
  );
}

export function About(props: { founder?: boolean }) {
  const founder = props.founder ?? CONTENT_FLAGS.aboutFounder;
  return (
    <>
      <PageHead title={ABOUT_HEAD.h1} lede={ABOUT_HEAD.lede} />

      <MarginBand id={ABOUT_SECTIONS.safety} title={SAFETY.title} lede={SAFETY.lede}>
        <Rows rows={SAFETY_ROWS} />
      </MarginBand>

      <MarginBand
        id={ABOUT_SECTIONS.sheet}
        title={RETIRE_THE_SHEET}
        lede={featureGroup('club-board').summary}
        aside={<StandaloneLink href={SEE_CLUBS.href}>{SEE_CLUBS.label}</StandaloneLink>}
      >
        <BeforeAfterList />
      </MarginBand>

      <Funding />

      {/* Left out of the HTML, not hidden, until the owner approves the text. */}
      {founder ? <Founder /> : null}

      <WriteToUs />

      <SignUpBand
        id={ABOUT_SECTIONS.beta}
        {...ABOUT_SIGN_UP}
        source="about"
        lede={BETA_LIST_LEDE}
      />
    </>
  );
}
