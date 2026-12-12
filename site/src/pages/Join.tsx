import { APP_NAME } from '@huntclub/shared';
import { Card } from '@huntclub/ui/components/card';
import type { ReactNode } from 'react';
import { withShareRef } from '@huntclub/shared/shareLinks';
import { INITIAL_JOIN_STATE, JOIN_HOOKS, JOIN_SHARE_REFS, type JoinState } from '../join/states';
import { Actions, Band, LinkButton, TextLink } from '../layout';
import { CTAS, PAGE_PATHS } from '../routes';

/** Content shown only in the given states (the page script picks one; see join/states.ts). */
function In(props: { states: readonly JoinState[]; children: ReactNode; className?: string }) {
  const attrs = { [JOIN_HOOKS.state]: props.states.join(' ') };
  return (
    <div {...attrs} hidden={!props.states.includes(INITIAL_JOIN_STATE)} className={props.className}>
      {props.children}
    </div>
  );
}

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
 * The invite landing page. Every state is in the HTML; the script shows the one the
 * invite link's fragment calls for. With no script it reads as a general invite.
 */
export function Join() {
  return (
    <Band wrapClassName="grid items-start gap-10 lg:grid-cols-[1fr_auto] lg:gap-16">
      <div className="grid max-w-[40rem] gap-5">
        <h1 className="text-display text-balance" {...{ [JOIN_HOOKS.heading]: '' }}>
          {JOIN_GENERIC_HEADING}
        </h1>

        <In states={['invalid']}>
          <p className="text-lede text-muted-foreground" role="alert">
            {JOIN_INVALID_NEXT_STEP}
          </p>
        </In>

        <In states={['generic', ...INVITES]} className="grid gap-6">
          <p className="text-lede text-muted-foreground">
            You&apos;re invited. {APP_NAME} shares a live map, chat and check-ins over small radios,
            so everyone can see each other with no cell service.
          </p>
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
        </In>

        <In states={INVITES}>
          <Actions>
            <LinkButton
              link={{ label: `Open in ${APP_NAME}`, href: PAGE_PATHS.download }}
              className="h-11 px-5"
              {...{ [JOIN_HOOKS.open]: '' }}
            />
            <LinkButton
              link={JOIN_BETA_LINK}
              variant="outline"
              className="h-11 px-5"
              {...SITE_LINK}
            />
          </Actions>
        </In>
      </div>

      {/* A computer: the invite as a QR code for the phone's camera (wide screens, a mouse). */}
      <In states={INVITES} className="hidden lg:pointer-fine:block">
        <Card className="w-fit gap-3 p-6">
          <h2 className="text-title">On a computer?</h2>
          <p className="text-muted-foreground">Scan this with your phone camera.</p>
          <div className="rounded-md bg-card [&_svg]:block" {...{ [JOIN_HOOKS.qr]: '' }} />
        </Card>
      </In>
    </Band>
  );
}
