import { encodeJoinUrl, nodeId } from '@huntclub/mesh';
import {
  DAY_MS,
  MEMBER_ROLE_LABELS,
  pluralize,
  type Member,
  type MemberRole,
} from '@huntclub/shared';
import { Alert, AlertDescription } from '@huntclub/ui/components/alert';
import { Badge } from '@huntclub/ui/components/badge';
import { Button } from '@huntclub/ui/components/button';
import { DataTable, type DataTableColumn } from '@huntclub/ui/components/data-table';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@huntclub/ui/components/dialog';
import { Input } from '@huntclub/ui/components/input';
import { NativeSelect, NativeSelectOption } from '@huntclub/ui/components/native-select';
import { Spinner } from '@huntclub/ui/components/spinner';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@huntclub/ui/components/tabs';
import { CircleAlert, Link2, Search, UserPlus } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ClubApi } from '../api/types';
import { CopyButton } from '../components/CopyButton';
import { EmptyState } from '../components/EmptyState';
import { formNote } from '../components/formText';
import { LabelledField } from '../components/LabelledField';
import { Loadable } from '../components/Loadable';
import { Page } from '../components/Page';
import { QrCode } from '../components/QrCode';
import { SearchInput } from '../components/SearchInput';
import { isOffline, useAsync } from '../components/useAsync';
import { formatDate } from '../format';
import { InitialsAvatar } from '../shell/InitialsAvatar';
import { useSignedInUser } from '../signedInUser';

/** How long a new member invite can stay valid, in days; the first is offered. */
export const INVITE_DAYS = [7, 14, 30] as const;
type InviteDays = (typeof INVITE_DAYS)[number];

/** The roster's word for a member with no radio paired yet. */
export const NO_RADIO = 'No radio paired';

/** The header's tally: "12 members, 2 admins and 1 guest" (guests are not members). */
export function rosterTally(list: readonly Member[]): string {
  const guests = list.filter((m) => m.role === 'guest').length;
  const admins = list.filter((m) => m.role === 'admin').length;
  const parts = [
    pluralize(list.length - guests, 'member'),
    admins ? pluralize(admins, 'admin') : null,
    guests ? pluralize(guests, 'guest') : null,
  ].filter(Boolean);
  return parts.length > 1
    ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
    : parts[0]!;
}

/** A role's Badge: Admin secondary, Member outline, Guest warning with when the pass ends. */
function RoleBadge(props: { member: Member }) {
  const { member: m } = props;
  if (m.role === 'admin') return <Badge variant="secondary">{MEMBER_ROLE_LABELS.admin}</Badge>;
  if (m.role === 'guest')
    return (
      <Badge variant="warning">
        {m.expiresAt ? `Guest until ${formatDate(m.expiresAt)}` : MEMBER_ROLE_LABELS.guest}
      </Badge>
    );
  return <Badge variant="outline">{MEMBER_ROLE_LABELS[m.role]}</Badge>;
}

type Filter = 'all' | MemberRole;

/** The invite: nothing is made until the admin asks (`idle`), then busy, then the link. */
type InviteState =
  | { kind: 'idle' }
  | { kind: 'busy' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; joinUrl: string; expiresAt: string };

/**
 * Members other than the signed-in admin. Without a known user (an ID token that could
 * not be read), the viewer is still on the roster, so one row is theirs.
 */
function otherMembers(list: readonly Member[], me: string | undefined): number {
  return me ? list.filter((m) => m.userId !== me).length : Math.max(0, list.length - 1);
}

/** The header's button and the dialog it opens: the roster's one invite path. */
export const INVITE_TITLE = 'Invite members';

/** The dialog's button that makes the invite. */
export const CREATE_INVITE = 'Create invite link';

/**
 * Members, their roles and radios (redesign spec 6.6). The header's "Invite members" opens the
 * invite Dialog: the club's QR code and link. There is no second invite button or card.
 */
export function Roster(props: { api: ClubApi }) {
  const members = useAsync(() => props.api.listMembers(), [props.api], {
    keepLastOn: isOffline,
    cache: 'members',
  });
  // Nothing is made on open: the invite is made only by its "Create invite link" button
  // (never by an effect, which could run twice and leave unused invites behind).
  const [invite, setInvite] = useState<InviteState>({ kind: 'idle' });
  const [days, setDays] = useState<InviteDays>(INVITE_DAYS[0]);
  const ready = members.status === 'ready';
  const makeInvite = () => {
    setInvite({ kind: 'busy' });
    void createInviteLink(props.api, days).then(setInvite);
  };

  return (
    <Page
      title="Roster"
      description={ready ? rosterTally(members.value) : undefined}
      // Invites need a club: only offered once the roster has loaded.
      actions={
        ready ? (
          <InviteDialog
            state={invite}
            days={days}
            onDays={setDays}
            onCreate={makeInvite}
            // A failed invite starts over next time; a made one stays to share again.
            onClose={() => setInvite((s) => (s.kind === 'error' ? { kind: 'idle' } : s))}
          />
        ) : null
      }
    >
      <Loadable state={members} skeleton="table">
        {(list) => <Members list={list} />}
      </Loadable>
    </Page>
  );
}

/**
 * Said under the table while the admin is the only member. It points to the header's Invite
 * members in words, with no button of its own: there is one invite action.
 */
export const NO_OTHER_MEMBERS = {
  title: 'No other members yet',
  line: `Use ${INVITE_TITLE} above to make the club's QR code. Hunters scan it with their phone camera.`,
  steps: [
    'Their app joins the club: its map, stands and areas.',
    'They show up in this list once their phone has a connection.',
  ],
} as const;

const FILTERS: readonly { value: Filter; label: string }[] = [
  { value: 'all', label: 'Everyone' },
  { value: 'admin', label: 'Admins' },
  { value: 'guest', label: 'Guests' },
];

function Members(props: { list: readonly Member[] }) {
  const me = useSignedInUser()?.userId;
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const count = (f: Filter) =>
    f === 'all' ? props.list.length : props.list.filter((m) => m.role === f).length;
  const rows = props.list.filter((m) => filter === 'all' || m.role === filter);
  // Kept across renders: a new cell component each render would remount every row.
  const columns = useMemo(() => memberColumns(me), [me]);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <Tabs value={filter} onValueChange={(v) => setFilter(v as Filter)} className="gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <SearchInput
            label="Find a member"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            wrapperClassName="w-[280px]"
          />
          <TabsList aria-label="Show">
            {FILTERS.map((f) => (
              <TabsTrigger key={f.value} value={f.value}>
                {f.label}{' '}
                <span className="text-muted-foreground tabular-nums">{count(f.value)}</span>
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        {/* Every tab has its panel (each trigger controls one); only the shown one holds the table. */}
        {FILTERS.map((f) => (
          <TabsContent key={f.value} value={f.value} forceMount hidden={f.value !== filter}>
            {f.value === filter ? (
              <DataTable
                caption="Club members"
                columns={columns}
                data={rows}
                getRowId={(m) => m.userId}
                filterColumn="name"
                filterValue={query.trim()}
                initialSorting={[{ id: 'name', desc: false }]}
                empty={
                  <EmptyState icon={Search} title="Nobody matches" titleAs="h3">
                    Check the spelling, or show everyone.
                  </EmptyState>
                }
              />
            ) : null}
          </TabsContent>
        ))}
      </Tabs>
      {otherMembers(props.list, me) === 0 ? (
        <EmptyState
          icon={UserPlus}
          title={NO_OTHER_MEMBERS.title}
          titleAs="h2"
          placement="page"
          steps={NO_OTHER_MEMBERS.steps}
        >
          {NO_OTHER_MEMBERS.line}
        </EmptyState>
      ) : null}
    </div>
  );
}

const muted = 'text-muted-foreground';

function memberColumns(me: string | undefined): DataTableColumn<Member>[] {
  return [
    {
      id: 'name',
      accessorFn: (m) => m.displayName,
      header: 'Member',
      filterFn: 'includesString',
      meta: { stack: 'title' },
      cell: ({ row: { original: m } }) => (
        <span className="flex min-w-0 items-center gap-3">
          <InitialsAvatar name={m.displayName} initials={m.initials} />
          <span className="grid min-w-0">
            <span className="truncate font-medium">{m.displayName}</span>
            {m.userId === me ? <span className={`text-small ${muted}`}>You</span> : null}
          </span>
        </span>
      ),
    },
    {
      accessorKey: 'role',
      header: 'Role',
      meta: { stack: 'end' },
      cell: ({ row: { original: m } }) => <RoleBadge member={m} />,
    },
    {
      id: 'radio',
      accessorFn: (m) => (m.nodeId === undefined ? '' : nodeId(m.nodeId)),
      header: 'Radio',
      cell: ({ row: { original: m } }) =>
        m.nodeId === undefined ? (
          <span className={muted}>{NO_RADIO}</span>
        ) : (
          <span className="tabular-nums">{nodeId(m.nodeId)}</span>
        ),
    },
    {
      accessorKey: 'createdAt',
      header: 'Joined',
      cell: ({ row: { original: m } }) => (
        <span className={`tabular-nums ${muted}`}>{formatDate(m.createdAt)}</span>
      ),
    },
  ];
}

/**
 * A new member invite as a join link. Channel first, invite last: a failed key read must not
 * leave an unused invite behind.
 */
async function createInviteLink(api: ClubApi, days: number): Promise<InviteState> {
  try {
    // The club's name goes in the link so the invite page can say "Join <club name>".
    const [channelSet, club] = await Promise.all([api.getClubChannelSet(), api.getClub()]);
    const created = await api.createInvite({
      role: 'member',
      expiresAt: new Date(Date.now() + days * DAY_MS).toISOString(),
    });
    // The one join-link builder (@huntclub/mesh); the https form works in any camera app.
    const target = {
      kind: 'club',
      clubId: created.clubId,
      inviteToken: created.token,
      ...(club ? { clubName: club.name } : {}),
    } as const;
    return {
      kind: 'ready',
      joinUrl: encodeJoinUrl({ channelSet, target }, { form: 'web' }),
      expiresAt: created.expiresAt,
    };
  } catch (error) {
    return {
      kind: 'error',
      message: isOffline(error)
        ? 'No connection. Try again when you are online.'
        : 'Could not make the invite. Try again.',
    };
  }
}

/** The copy button's word: what it copies. */
export const COPY_INVITE = 'Copy invite link';

/**
 * The invite Dialog (480): how long the link works and Create invite link; then the QR code (160
 * on white) and the link in a read-only Input with Copy, and when it stops working. Done closes.
 */
function InviteDialog(props: {
  state: InviteState;
  days: InviteDays;
  onDays: (days: InviteDays) => void;
  onCreate: () => void;
  onClose: () => void;
}) {
  const { state } = props;
  return (
    <Dialog onOpenChange={(open) => (open ? undefined : props.onClose())}>
      <DialogTriggerButton />
      <DialogContent className="max-w-[480px]">
        <DialogHeader>
          <DialogTitle>{INVITE_TITLE}</DialogTitle>
          <DialogDescription>
            New members scan the code with their phone camera. It adds them to the club and its
            radio channel, for as many hunters as you send it to.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4" aria-live="polite">
          {state.kind === 'idle' || state.kind === 'error' ? (
            <LabelledField label="Link works for">
              {(field) => (
                <NativeSelect
                  {...field}
                  value={props.days}
                  onChange={(e) => props.onDays(Number(e.target.value) as InviteDays)}
                  wrapperClassName="relative max-w-[200px]"
                >
                  {INVITE_DAYS.map((d) => (
                    <NativeSelectOption key={d} value={d}>
                      {pluralize(d, 'day')}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              )}
            </LabelledField>
          ) : null}
          {state.kind === 'idle' ? (
            <Button className="justify-self-start" onClick={props.onCreate}>
              <Link2 aria-hidden />
              {CREATE_INVITE}
            </Button>
          ) : null}
          {state.kind === 'busy' ? (
            <p className={`${formNote} flex items-center gap-2`} role="status">
              <Spinner className="size-4" />
              Making invite…
            </p>
          ) : null}
          {state.kind === 'error' ? (
            <Alert variant="destructive" role="alert">
              <CircleAlert aria-hidden />
              <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
                {state.message}
                <Button variant="outline" size="sm" onClick={props.onCreate}>
                  Try again
                </Button>
              </AlertDescription>
            </Alert>
          ) : null}
          {state.kind === 'ready' ? (
            <>
              <div className="w-40 justify-self-center rounded-md bg-white p-3">
                <QrCode value={state.joinUrl} label="Club invite QR code" />
              </div>
              <LabelledField
                label="Or send this link"
                hint={`Works until ${formatDate(state.expiresAt)}.`}
              >
                {(field) => (
                  <div className="flex items-center gap-2">
                    <Input
                      {...field}
                      readOnly
                      value={state.joinUrl}
                      data-testid="invite-link"
                      onFocus={(e) => e.currentTarget.select()}
                      wrapperClassName="min-w-0 flex-1"
                    />
                    <CopyButton text={state.joinUrl} label={COPY_INVITE} />
                  </div>
                )}
              </LabelledField>
            </>
          ) : null}
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Done</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The header's Invite members: the page's one primary action. */
function DialogTriggerButton() {
  return (
    <DialogTrigger asChild>
      <Button>
        <UserPlus aria-hidden />
        {INVITE_TITLE}
      </Button>
    </DialogTrigger>
  );
}
