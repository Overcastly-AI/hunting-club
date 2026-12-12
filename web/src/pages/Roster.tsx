import { nodeId } from '@huntclub/mesh';
import {
  ADMIN_PAGES,
  CLUB_QR_SCAN_PATH,
  errorText,
  isLiveInvite,
  MEMBER_ROLE_LABELS,
  memberActionProblem,
  pluralize,
  type Invite,
  type Member,
  type MemberRole,
} from '@huntclub/shared';
import { Alert, AlertDescription } from '@huntclub/ui/components/alert';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@huntclub/ui/components/alert-dialog';
import { Badge } from '@huntclub/ui/components/badge';
import { Button } from '@huntclub/ui/components/button';
import { DataTable, type DataTableColumn } from '@huntclub/ui/components/data-table';
import { Spinner } from '@huntclub/ui/components/spinner';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@huntclub/ui/components/tabs';
import { CircleAlert, QrCode as QrIcon, Search, Trash2, UserPlus } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ClubApi } from '../api/types';
import { BusyButton } from '../components/BusyButton';
import {
  ClubInvite,
  clubQrFor,
  INVITE_TITLE,
  inviteFailure,
  joinParts,
  MEMBER_SIGNS_IN,
} from '../components/ClubInvite';
import { ClubQrSheet, worksUntil, type ClubQr } from '../components/ClubQrSheet';
import { EmptyState } from '../components/EmptyState';
import { formError, formNote } from '../components/formText';
import { Loadable } from '../components/Loadable';
import { Loading } from '../components/Loading';
import { filledShape, LineShape } from '../components/shapes';
import { Page } from '../components/Page';
import { SearchInput } from '../components/SearchInput';
import { useToast } from '../components/Toasts';
import { isLoading, isOffline, useAsync, type AsyncResult } from '../components/useAsync';
import { formatDate } from '../format';
import { InitialsAvatar } from '../shell/InitialsAvatar';
import { useReloadShell } from '../shell/shellClub';
import { useMyMembership, useSignedInUser } from '../signedInUser';
import {
  MemberActions,
  MemberMenu,
  MemberRowButton,
  type MemberAction,
  type OpenMemberAction,
} from './rosterActions';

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

/**
 * Members other than the signed-in admin. Without a known user (an ID token that could
 * not be read), the viewer is still on the roster, so one row is theirs.
 */
function otherMembers(list: readonly Member[], me: string | undefined): number {
  return me ? list.filter((m) => m.userId !== me).length : Math.max(0, list.length - 1);
}

/** Said instead of Invite members to anyone who is not a club admin (the club API refuses them). */
export const ONLY_ADMINS_INVITE = 'Only club admins can invite members.';

/** The admin's list of invites someone could still join with. */
export const ACTIVE_INVITES = {
  title: 'Active invites',
  none: `None right now. ${INVITE_TITLE} makes one.`,
  show: 'Show QR code',
  loading: 'Loading invites',
  loadFailed: errorText("Couldn't load the invites."),
  /** Revoke an unused invite (A11): its QR code and link stop letting anyone join. */
  revoke: 'Revoke',
  revokeTitle: "Revoke this invite? Anyone holding the QR code can't join with it.",
  keep: 'Keep invite',
  revoking: 'Revoking…',
  revoked: 'Invite revoked',
} as const;

/**
 * Members, their roles and radios (redesign spec 6.6). The header's "Invite members" opens the
 * invite Dialog: the club's QR code and link. There is no second invite button or card.
 */
export function Roster(props: { api: ClubApi }) {
  const members = useAsync(() => props.api.listMembers(), [props.api], {
    keepLastOn: isOffline,
    cache: 'members',
    what: 'the members',
  });
  // Only admins invite: anyone else is never offered it (the club API would refuse them).
  const me = useMyMembership(members.status === 'ready' ? members.value : undefined);
  const admin = me?.role === 'admin';
  // Invites are listed for admins only: anyone else's list is refused by the club API. Before
  // the role is known there is no list (null), never an empty one: the admin's own list then
  // loads behind its shape, not behind "No active invites" (useAsync keeps the last value).
  const invites = useAsync<readonly Invite[] | null>(
    () => (admin ? props.api.listInvites() : Promise.resolve(null)),
    [props.api, admin],
    { keepLastOn: isOffline, what: 'the invites' },
  );
  // The Club QR code shown over the whole window (Show full screen, or an active invite's).
  const [shown, setShown] = useState<ClubQr | null>(null);
  // A member's sheet or action dialog, opened from their row (admins only).
  const [action, setAction] = useState<MemberAction | null>(null);
  const reloadShell = useReloadShell();
  const ready = members.status === 'ready';
  const memberChanged = (userId: string, member: Member | null) => {
    members.change((list) =>
      member
        ? list.map((m) => (m.userId === userId ? member : m))
        : list.filter((m) => m.userId !== userId),
    );
    if (userId === me?.userId) reloadShell(); // the account menu follows your own name and role
  };
  return (
    <Page
      title={ADMIN_PAGES.roster}
      description={ready ? rosterTally(members.value) : undefined}
      // Invites need a club and an admin: only offered once the roster says who you are.
      actions={
        ready && admin ? (
          <ClubInvite
            api={props.api}
            onMade={invites.reload}
            trigger={
              <Button>
                <UserPlus aria-hidden />
                {INVITE_TITLE}
              </Button>
            }
          />
        ) : null
      }
    >
      <Loadable state={members} skeleton="table">
        {(list) => (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-8">
            {me && !admin ? <p className={formNote}>{ONLY_ADMINS_INVITE}</p> : null}
            <Members list={list} onOpen={admin ? setAction : null} />
            {admin ? (
              <MemberActions
                api={props.api}
                roster={list}
                me={me?.userId}
                noRadio={NO_RADIO}
                action={action}
                onOpen={setAction}
                onClose={() => setAction(null)}
                onChanged={memberChanged}
              />
            ) : null}
            {admin ? <ActiveInvites api={props.api} invites={invites} onShow={setShown} /> : null}
          </div>
        )}
      </Loadable>
      <ClubQrSheet qr={shown} onClose={() => setShown(null)} />
    </Page>
  );
}

/**
 * Said under the table while the admin is the only member. It points to the header's Invite
 * members in words, with no button of its own: there is one invite action.
 */
export const NO_OTHER_MEMBERS = {
  title: 'No other members yet',
  line: `Use ${INVITE_TITLE} above to make the Club QR code. Members scan it in the app (${CLUB_QR_SCAN_PATH}) or with their phone camera.`,
  steps: ['Their app joins the club: its map, stands and zones.', MEMBER_SIGNS_IN],
} as const;

const FILTERS: readonly { value: Filter; label: string }[] = [
  { value: 'all', label: 'Everyone' },
  { value: 'admin', label: 'Admins' },
  { value: 'guest', label: 'Guests' },
];

/** The roster's table; an admin's rows open the member's sheet and carry their actions menu. */
function Members(props: { list: readonly Member[]; onOpen: OpenMemberAction | null }) {
  const me = useSignedInUser()?.userId;
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const count = (f: Filter) =>
    f === 'all' ? props.list.length : props.list.filter((m) => m.role === f).length;
  const rows = props.list.filter((m) => filter === 'all' || m.role === filter);
  // Kept across renders: a new cell component each render would remount every row.
  const columns = useMemo(() => memberColumns(me, props.onOpen), [me, props.onOpen]);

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
          // Not a Tab stop of its own: the table's scroll region is the one stop, with its ring.
          <TabsContent
            key={f.value}
            value={f.value}
            forceMount
            hidden={f.value !== filter}
            tabIndex={-1}
          >
            {f.value === filter ? (
              <DataTable
                caption="Club members"
                columns={columns}
                data={rows}
                getRowId={(m) => m.userId}
                // An admin's row is one button (its name's, stretched), so it is the row's frame.
                {...(props.onOpen ? { rowProps: () => ({ className: 'relative' }) } : {})}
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

function memberColumns(
  me: string | undefined,
  onOpen: OpenMemberAction | null,
): DataTableColumn<Member>[] {
  const who = (m: Member) => (
    <>
      <InitialsAvatar name={m.displayName} initials={m.initials} />
      <span className="grid min-w-0">
        <span className="truncate font-medium">{m.displayName}</span>
        {m.userId === me ? <span className={`text-small ${muted}`}>You</span> : null}
      </span>
    </>
  );
  return [
    {
      id: 'name',
      accessorFn: (m) => m.displayName,
      header: 'Member',
      filterFn: 'includesString',
      meta: { stack: 'title' },
      cell: ({ row: { original: m } }) =>
        onOpen ? (
          <MemberRowButton member={m} onOpen={onOpen}>
            {who(m)}
          </MemberRowButton>
        ) : (
          <span className="flex min-w-0 items-center gap-3">{who(m)}</span>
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
    ...(onOpen
      ? [
          {
            id: 'actions',
            header: () => <span className="sr-only">Actions</span>,
            enableSorting: false,
            meta: { stack: 'end', fit: true },
            cell: ({ row: { original: m } }) => <MemberMenu member={m} onOpen={onOpen} />,
          } satisfies DataTableColumn<Member>,
        ]
      : []),
  ];
}

/** "Not used yet.", "Used 3 times." or, with a limit, "1 of 5 uses." */
function inviteUses(invite: Invite): string {
  if (invite.maxUses !== undefined) return `${invite.uses} of ${pluralize(invite.maxUses, 'use')}.`;
  return invite.uses === 0 ? 'Not used yet.' : `Used ${pluralize(invite.uses, 'time')}.`;
}

/**
 * The invites someone could still join with (shared isLiveInvite), soonest to stop first, each
 * with Show QR code: the Club QR code again, full screen, without making a new invite.
 */
function ActiveInvites(props: {
  api: ClubApi;
  invites: AsyncResult<readonly Invite[] | null>;
  onShow: (qr: ClubQr) => void;
}) {
  const { invites } = props;
  const [now] = useState(() => Date.now());
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  // The invite whose Revoke asks to confirm.
  const [revoking, setRevoking] = useState<Invite | null>(null);
  const show = (invite: Invite) => {
    setBusy(invite.id);
    setFailed(null);
    joinParts(props.api)
      .then((parts) => props.onShow(clubQrFor(parts, invite)))
      .catch((error: unknown) => setFailed(inviteFailure(error, 'Could not show the QR code.')))
      .finally(() => setBusy(null));
  };
  const live =
    invites.status === 'ready' && invites.value
      ? invites.value
          .filter((invite) => isLiveInvite(invite, now))
          .sort((a, b) => Date.parse(a.expiresAt) - Date.parse(b.expiresAt))
      : [];
  return (
    <section
      aria-labelledby="active-invites"
      aria-busy={isLoading(invites) || undefined}
      className="grid gap-3"
    >
      <h2 id="active-invites" className="m-0 text-title">
        {ACTIVE_INVITES.title}
      </h2>
      {invites.status === 'loading' || (invites.status === 'ready' && !invites.value) ? (
        <Loading label={ACTIVE_INVITES.loading} shape={<InviteRowsShape />} />
      ) : invites.status !== 'ready' ? (
        <Alert variant="destructive" role="alert">
          <CircleAlert aria-hidden />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            {invites.status === 'error' ? invites.message : ACTIVE_INVITES.loadFailed}
            <Button variant="outline" size="sm" onClick={invites.reload}>
              Try again
            </Button>
          </AlertDescription>
        </Alert>
      ) : live.length === 0 ? (
        <p className={formNote}>{ACTIVE_INVITES.none}</p>
      ) : (
        <ul className={INVITE_LIST} aria-label={ACTIVE_INVITES.title}>
          {live.map((invite) => (
            <li key={invite.id} className={INVITE_ROW}>
              <span className="grid min-w-0">
                <span className="font-medium">{MEMBER_ROLE_LABELS[invite.role]} invite</span>
                <span className={`text-label ${muted}`}>
                  {worksUntil(invite.expiresAt)} {inviteUses(invite)}
                </span>
              </span>
              <span className={INVITE_ACTIONS}>
                <Button
                  variant="outline"
                  disabled={busy !== null}
                  aria-label={`${ACTIVE_INVITES.show}, ${inviteName(invite)}`}
                  onClick={() => show(invite)}
                >
                  {busy === invite.id ? <Spinner className="size-4" /> : <QrIcon aria-hidden />}
                  {ACTIVE_INVITES.show}
                </Button>
                <Button
                  variant="outline"
                  className="border-destructive text-destructive"
                  aria-label={`${ACTIVE_INVITES.revoke}, ${inviteName(invite)}`}
                  onClick={() => setRevoking(invite)}
                >
                  <Trash2 aria-hidden />
                  {ACTIVE_INVITES.revoke}
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {failed ? (
        <p className={formError} role="alert">
          {failed}
        </p>
      ) : null}
      <RevokeInviteDialog
        api={props.api}
        invite={revoking}
        onClose={() => setRevoking(null)}
        onRevoked={(id) => invites.change((list) => list?.filter((i) => i.id !== id) ?? null)}
      />
    </section>
  );
}

/** The active invites' list, a row of it, and the row's buttons (the rows and their shape). */
const INVITE_LIST = 'm-0 grid list-none divide-y divide-border p-0';
const INVITE_ROW = 'flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3';
const INVITE_ACTIVE_ROWS = 2;
const INVITE_ACTIONS = 'flex flex-wrap items-center gap-2';

/**
 * The active invites while they load: rows as the list draws them, their two lines at their own
 * line heights and their buttons at their own size (unseen words), so nothing moves when they land.
 */
function InviteRowsShape() {
  return (
    <ul aria-hidden className={INVITE_LIST}>
      {Array.from({ length: INVITE_ACTIVE_ROWS }, (_, i) => (
        <li key={i} className={INVITE_ROW}>
          <span className="grid min-w-0">
            <LineShape className="w-32" />
            <span className="text-label">
              <LineShape className="w-56" />
            </span>
          </span>
          <span className={INVITE_ACTIONS}>
            {[ACTIVE_INVITES.show, ACTIVE_INVITES.revoke].map((label) => (
              <Button key={label} asChild variant="outline" className={filledShape}>
                <span>
                  <QrIcon aria-hidden />
                  {label}
                </span>
              </Button>
            ))}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** An invite as its buttons name it: "member invite until Dec 19, 2026". */
const inviteName = (invite: Invite) =>
  `${MEMBER_ROLE_LABELS[invite.role].toLowerCase()} invite until ${formatDate(invite.expiresAt)}`;

/** Revoke (A11): a decision, then the invite is gone from the club and from Active invites. */
function RevokeInviteDialog(props: {
  api: ClubApi;
  invite: Invite | null;
  onClose: () => void;
  onRevoked: (inviteId: string) => void;
}) {
  const { invite } = props;
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const close = () => {
    if (busy) return;
    setFailed(null);
    props.onClose();
  };
  const revoke = async () => {
    if (!invite) return;
    setBusy(true);
    setFailed(null);
    try {
      await props.api.revokeInvite(invite.id);
      props.onRevoked(invite.id);
      toast({ tone: 'success', title: ACTIVE_INVITES.revoked });
      setBusy(false);
      props.onClose();
    } catch (error) {
      setBusy(false);
      setFailed(memberActionProblem(error));
    }
  };
  return (
    <AlertDialog open={invite !== null} onOpenChange={(open) => (open ? undefined : close())}>
      <AlertDialogContent className="max-w-[480px]">
        <AlertDialogHeader>
          <AlertDialogTitle>{ACTIVE_INVITES.revokeTitle}</AlertDialogTitle>
        </AlertDialogHeader>
        {invite ? (
          <p className={formNote}>
            {worksUntil(invite.expiresAt)} {inviteUses(invite)}
          </p>
        ) : null}
        {failed ? (
          <p className={formError} role="alert">
            {failed}
          </p>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{ACTIVE_INVITES.keep}</AlertDialogCancel>
          <BusyButton
            variant="destructive"
            busy={busy}
            busyLabel={ACTIVE_INVITES.revoking}
            icon={<Trash2 aria-hidden />}
            onClick={() => void revoke()}
          >
            {ACTIVE_INVITES.revoke}
          </BusyButton>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
