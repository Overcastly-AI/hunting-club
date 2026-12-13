import {
  type ContactMessagePage,
  type ContactMessageRecord,
  formatClockTime,
  loadFailedMessage,
} from '@huntclub/shared';
import { Alert, AlertDescription } from '@huntclub/ui/components/alert';
import { focusRing } from '@huntclub/ui/lib/styles';
import { cn } from '@huntclub/ui/lib/utils';
import { CircleAlert, History, Inbox } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import type { ClubApi } from '../api/types';
import { BusyButton } from '../components/BusyButton';
import { EmptyState } from '../components/EmptyState';
import { Loadable } from '../components/Loadable';
import { Page } from '../components/Page';
import { QUERIES } from '../components/queryCache';
import { useAsync } from '../components/useAsync';
import { useBusyAction } from '../components/useBusyAction';
import { formatLocalDay } from '../format';
import { LOG_ENTRY } from '../shell/layout';
import { NotFound } from './NotFound';
import { OPERATOR_COPY } from './operatorCopy';
import { PilotClubs } from './PilotClubs';
import { SiteVisits } from './SiteVisits';

/** A sender's address: opens a reply in the mail app; a 48 px target on touch. */
const replyLink = cn(
  'relative hit w-fit rounded-sm text-label text-muted-foreground underline underline-offset-4 hover:text-foreground',
  focusRing,
);

/**
 * The Operator area (operators only; GET /operator/me): the site's contact messages, read-only,
 * newest first, a page at a time, then the site's visit counts (SiteVisits) and the pilot clubs
 * (PilotClubs). Anyone else who types its address gets Page not found, as for
 * any page they cannot see, and the club API refuses them the messages (403) whatever the page does.
 */
export function Operator(props: { api: ClubApi }) {
  const state = useAsync(
    async () => ((await props.api.isOperator()) ? props.api.listContactMessages() : null),
    [props.api],
    { cache: QUERIES.contactMessages, accountWide: true, what: 'the contact messages' },
  );
  if (state.status === 'ready' && state.value === null) return <NotFound signedIn />;
  return (
    <Page title={OPERATOR_COPY.title} description={OPERATOR_COPY.description}>
      <Loadable state={state} skeleton="table">
        {(first) =>
          first ? (
            <>
              <ContactMessages api={props.api} first={first} />
              <SiteVisits api={props.api} />
              <PilotClubs api={props.api} />
            </>
          ) : null
        }
      </Loadable>
    </Page>
  );
}

/**
 * The messages loaded so far from `first`, and the next page's place while there are more:
 * `loadOlder` adds it (busy while it loads, its failure until the next try). A reload (Try
 * again) starts the list over.
 */
function useOlderMessages(api: ClubApi, first: ContactMessagePage) {
  const [pages, setPages] = useState<readonly ContactMessagePage[]>([first]);
  const { busy, failed, run } = useBusyAction();
  useEffect(() => setPages([first]), [first]);
  const next = pages.at(-1)?.next;
  const loadOlder = async () => {
    if (!next) return;
    await run(
      async () => {
        const page = await api.listContactMessages(next);
        setPages((loaded) => [...loaded, page]);
      },
      (error) => loadFailedMessage('older messages', error),
    );
  };
  return { messages: pages.flatMap((page) => page.messages), next, busy, failed, loadOlder };
}

/** The messages loaded so far, and Show older messages while there are more. */
function ContactMessages(props: { api: ClubApi; first: ContactMessagePage }) {
  const headingId = useId();
  const { messages, next, busy, failed, loadOlder } = useOlderMessages(props.api, props.first);
  return (
    <section aria-labelledby={headingId} className="mt-6 grid gap-1">
      <h2 id={headingId} className="m-0 text-title">
        {OPERATOR_COPY.messages}
      </h2>
      <p className="m-0 text-label text-muted-foreground">{OPERATOR_COPY.messagesNote}</p>
      {messages.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title={OPERATOR_COPY.emptyTitle}
          titleAs="h3"
          placement="page"
          className="mt-4"
        >
          {OPERATOR_COPY.empty}
        </EmptyState>
      ) : (
        <ol aria-labelledby={headingId} className="m-0 mt-2 list-none divide-y divide-border p-0">
          {messages.map((message) => (
            <MessageEntry key={message.id} message={message} />
          ))}
        </ol>
      )}
      {failed ? (
        <Alert variant="destructive" role="alert" className="mt-4">
          <CircleAlert aria-hidden />
          <AlertDescription>{failed}</AlertDescription>
        </Alert>
      ) : null}
      {next ? (
        <div className="mt-4">
          <BusyButton
            variant="outline"
            size="lg"
            busy={busy}
            busyLabel={OPERATOR_COPY.loadingOlder}
            icon={<History aria-hidden />}
            onClick={() => void loadOlder()}
          >
            {OPERATOR_COPY.older}
          </BusyButton>
        </div>
      ) : null}
    </section>
  );
}

/** One message as a logbook entry: when it came in, then who sent it, their address and words. */
function MessageEntry(props: { message: ContactMessageRecord }) {
  const { message } = props;
  const nameId = useId();
  return (
    <li className={LOG_ENTRY}>
      <time
        dateTime={message.createdAt}
        className="flex gap-2 text-label text-muted-foreground tabular-nums sm:flex-col sm:gap-0"
      >
        <span className="font-semibold text-foreground">{formatLocalDay(message.createdAt)}</span>
        <span>{formatClockTime(new Date(message.createdAt))}</span>
      </time>
      <article aria-labelledby={nameId} className="grid min-w-0 gap-1">
        <h3 id={nameId} className="m-0 text-title">
          {message.name}
        </h3>
        <a className={replyLink} href={`mailto:${message.email}`}>
          {message.email}
        </a>
        <p className="m-0 mt-2 max-w-prose text-body break-words whitespace-pre-wrap">
          {message.message}
        </p>
      </article>
    </li>
  );
}
