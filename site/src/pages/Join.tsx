import { APP_NAME } from '@huntclub/shared';
import { Card } from '@huntclub/ui/components/card';
import { cn } from '@huntclub/ui/lib/utils';
import type { ReactNode } from 'react';
import { withShareRef } from '@huntclub/shared/shareLinks';
import {
  INITIAL_JOIN_STATE,
  JOIN_HEADINGS,
  JOIN_HOOKS,
  JOIN_SHARE_REFS,
  type JoinState,
} from '../join/states';
import { Actions, Band, LinkButton, TextLink } from '../layout';
import { PAGE_PATHS } from '../routes';
import { CONTACT_US, CTAS } from '../links';

/**
 * Content shown only in the given states (the page script picks one; see join/states.ts). `hold`:
 * while hidden it still holds its place (inert and invisible: out of reach of a screen reader,
 * Tab and Find), so the page never moves when the script picks the state: every state's content
 * is in the HTML before the script runs, and the space for the tallest is kept from the first
 * paint (JOIN_HOOKS.hold).
 */
function In(props: {
  states: readonly JoinState[];
  children: ReactNode;
  className?: string;
  hold?: boolean;
}) {
  const shown = props.states.includes(INITIAL_JOIN_STATE);
  const attrs = {
    [JOIN_HOOKS.state]: props.states.join(' '),
    ...(props.hold ? { [JOIN_HOOKS.hold]: '', inert: !shown } : { hidden: !shown }),
  };
  return (
    <div {...attrs} className={cn(props.hold && 'inert:invisible', props.className)}>
      {props.children}
    </div>
  );
}

/** The states' alternatives, stacked in one cell: the cell is as tall as the tallest. */
const STACK = 'grid [&>*]:[grid-area:1/1]';

/** The page's H1 words (and their unseen copies, which must wrap as it does). */
const HEADING = 'text-display text-balance';

const INVITES: readonly JoinState[] = ['club', 'party'];

/**
 * The beta list, tagged with where the visitor came from (launch order B3): the state the page
 * opens in, which the script retags for the invite it reads (JOIN_SHARE_REFS).
 */
export const JOIN_BETA_LINK = {
  ...CTAS.beta,
  href: withShareRef(CTAS.beta.href, JOIN_SHARE_REFS[INITIAL_JOIN_STATE]),
};
const SITE_LINK = { [JOIN_HOOKS.site]: '' };

/** The H1 before the script runs (and with no script): a general invite. */
export const JOIN_GENERIC_HEADING = `Hunt with ${APP_NAME}`;

/** The one thing to do about an invite link that is missing or invalid. */
export const JOIN_INVALID_NEXT_STEP =
  'Ask the person who invited you to send a new invite link or QR code.';

const JOIN_STEPS = [
  {
    title: 'Install the app',
    text: (
      <>
        Skip this if you have it.{' '}
        <TextLink href={JOIN_BETA_LINK.href} {...SITE_LINK}>
          How to get the app
        </TextLink>
        .
      </>
    ),
  },
  {
    title: 'Open this invite on your phone',
    text: 'If you just installed the app, open this link again.',
  },
  { title: 'The app sets up your radio', text: 'Then you are ready to hunt.' },
];

/**
 * The heading. Its place is the tallest of its states' words (unseen copies beside it), so it
 * never grows when the script sets the state's words.
 */
function JoinHeading() {
  return (
    <div className={cn(STACK, HEADING)}>
      <h1 {...{ [JOIN_HOOKS.heading]: '' }}>{JOIN_GENERIC_HEADING}</h1>
      {Object.values(JOIN_HEADINGS).map((words) => (
        <span key={words} aria-hidden="true" className="invisible">
          {words}
        </span>
      ))}
    </div>
  );
}

/** The steps to join, numbered. */
function JoinSteps() {
  return (
    <ol className="grid border-t border-border">
      {JOIN_STEPS.map((step, i) => (
        <li
          key={step.title}
          className="grid grid-cols-[2rem_1fr] gap-x-3 border-b border-border py-4"
        >
          <span
            aria-hidden="true"
            className="row-span-2 text-title text-muted-foreground tabular-nums"
          >
            {i + 1}
          </span>
          <h2 className="text-title">{step.title}</h2>
          <p className="text-muted-foreground">{step.text}</p>
        </li>
      ))}
    </ol>
  );
}

/** An invite's actions: open it in the app, or join the beta. */
function JoinActions() {
  return (
    <In states={INVITES} hold>
      <Actions>
        <LinkButton
          link={{ label: `Open in ${APP_NAME}`, href: PAGE_PATHS.download }}
          className="h-11 px-5"
          {...{ [JOIN_HOOKS.open]: '' }}
        />
        <LinkButton link={JOIN_BETA_LINK} variant="outline" className="h-11 px-5" {...SITE_LINK} />
      </Actions>
    </In>
  );
}

/**
 * A computer: the invite as a QR code for the phone's camera (wide screens, a mouse). Its QR
 * code's place is held (the script draws it), so the card never grows.
 */
function ComputerQr() {
  return (
    <In states={INVITES} className="hidden lg:pointer-fine:block">
      <Card className="w-fit gap-3 p-6">
        <h2 className="text-title">On a computer?</h2>
        <p className="max-w-tag text-muted-foreground">Scan this with your phone camera.</p>
        <div
          className="size-60 rounded-md bg-card [&_svg]:block [&_svg]:size-full"
          {...{ [JOIN_HOOKS.qr]: '' }}
        />
      </Card>
    </In>
  );
}

/**
 * The invite landing page. Every state is in the HTML; the script shows the one the
 * invite link's fragment calls for. With no script it reads as a general invite.
 */
export function Join() {
  return (
    <Band wrapClassName="grid items-start gap-10 lg:grid-cols-[1fr_auto] lg:gap-16">
      <div className="grid max-w-section gap-5">
        <JoinHeading />

        <div className={STACK}>
          <In states={['invalid']} hold>
            <p className="text-lede text-muted-foreground" role="alert">
              {JOIN_INVALID_NEXT_STEP}
            </p>
            {/* docs/SITE_BRIEF.md §4C: the error state keeps its words and adds the contact link. */}
            <p className="mt-4">
              Still stuck? <TextLink href={CONTACT_US.href}>{CONTACT_US.label}</TextLink>.
            </p>
          </In>

          <In states={['generic', ...INVITES]} hold className="grid content-start gap-6">
            <p className="text-lede text-muted-foreground">
              You&apos;re invited. {APP_NAME} shares a live map, chat and check-ins over small
              radios, so everyone can see each other with no cell service.
            </p>
            <JoinSteps />

            <JoinActions />
          </In>
        </div>
      </div>

      <ComputerQr />
    </Band>
  );
}
