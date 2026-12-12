import { encodeJoinUrl, nodeId } from '@huntclub/mesh';
import {
  CLUB_QR_SCAN_PATH,
  clubLocationPolicy,
  ClubApiRequestError,
  DAY_MS,
  INVITE_DAYS,
  isLiveInvite,
  MEMBER_ROLE_LABELS,
  memberActionProblem,
  pluralize,
  type Club,
  type Invite,
  type Member,
  type MemberRole,
  NO_CONNECTION,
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
import {
  CircleAlert,
  CreditCard,
  Info,
  Link2,
  Maximize,
  QrCode as QrIcon,
  Search,
  Trash2,
  UserPlus,
} from 'lucide-react';
import type { ChannelSet } from '@huntclub/mesh';
import { useMemo, useState } from 'react';
import type { ClubApi } from '../api/types';
import { BusyButton } from '../components/BusyButton';
import { CLUB_QR_SHEET, ClubQrSheet, worksUntil, type ClubQr } from '../components/ClubQrSheet';
import { CopyButton } from '../components/CopyButton';
import { EmptyState } from '../components/EmptyState';
import { formError, formNote } from '../components/formText';
import { LabelledField } from '../components/LabelledField';
import { Loadable } from '../components/Loadable';
import { Page } from '../components/Page';
import { QrCode } from '../components/QrCode';
import { SearchInput } from '../components/SearchInput';
import { useToast } from '../components/Toasts';
import { isLoading, isOffline, useAsync, type AsyncResult } from '../components/useAsync';
import { formatDate } from '../format';
import { InitialsAvatar } from '../shell/InitialsAvatar';
import { pageHref } from '../shell/routes';
import { useReloadShell } from '../shell/shellClub';
import { useMyMembership, useSignedInUser } from '../signedInUser';
import {
  MemberActions,
  MemberMenu,
  MemberRowButton,
  type MemberAction,
  type OpenMemberAction,
} from './rosterActions';

/** How long a new member invite can stay valid, in days (the shared choices; the first is offered). */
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
  /** The club service refused it: no open club plan, so nobody could join with it. */
  | { kind: 'needsPlan' }
  | { kind: 'ready'; qr: ClubQr };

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

/** Said instead of Invite members to anyone who is not a club admin (the club API refuses them). */
export const ONLY_ADMINS_INVITE = 'Only club admins can invite members.';

/**
 * Said instead of an invite while the club has no open plan: members can only join a club with
 * one (the club service refuses the invite, and would refuse every phone that scanned it).
 */
export const INVITE_PLAN_NEEDED =
  'Members can join once the club plan is on. Start or renew it in Billing, then make the invite.';

/**
 * Said with every invite: someone an admin took off the roster is refused by invites made before
 * that (the club API's member_removed), so they need this new one, or to be added back.
 */
export const REMOVED_NEED_NEW_INVITE =
  'Someone you took off the roster can only rejoin with an invite made since then.';

/** How a new member finishes joining, said wherever the admin makes or waits on an invite. */
export const MEMBER_SIGNS_IN =
  'They sign in once in the app with their email, then show up on the roster.';

/** Opens the Club QR code over the whole window, to scan from a phone or print. */
export const SHOW_FULL_SCREEN = 'Show full screen';

/** The admin's list of invites someone could still join with. */
export const ACTIVE_INVITES = {
  title: 'Active invites',
  none: `None right now. ${INVITE_TITLE} makes one.`,
  show: 'Show QR code',
  loadFailed: 'Could not load the invites.',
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
  });
  // Only admins invite: anyone else is never offered it (the club API would refuse them).
  const me = useMyMembership(members.status === 'ready' ? members.value : undefined);
  const admin = me?.role === 'admin';
  // Invites are listed for admins only: anyone else's list is refused by the club API.
  const invites = useAsync(
    () => (admin ? props.api.listInvites() : Promise.resolve([])),
    [props.api, admin],
    { keepLastOn: isOffline },
  );
  // The Club QR code shown over the whole window (Show full screen, or an active invite's).
  const [shown, setShown] = useState<ClubQr | null>(null);
  // Nothing is made on open: the invite is made only by its "Create invite link" button
  // (never by an effect, which could run twice and leave unused invites behind).
  const [invite, setInvite] = useState<InviteState>({ kind: 'idle' });
  const [days, setDays] = useState<InviteDays>(INVITE_DAYS[0]);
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
  const makeInvite = () => {
    setInvite({ kind: 'busy' });
    void createInviteLink(props.api, days).then((made) => {
      setInvite(made);
      if (made.kind === 'ready') invites.reload();
    });
  };

  return (
    <Page
      title="Roster"
      description={ready ? rosterTally(members.value) : undefined}
      // Invites need a club and an admin: only offered once the roster says who you are.
      actions={
        ready && admin ? (
          <InviteDialog
            state={invite}
            days={days}
            onDays={setDays}
            onCreate={makeInvite}
            onFullScreen={setShown}
            // A failed invite starts over next time; a made one stays to share again.
            onClose={() =>
              setInvite((s) =>
                s.kind === 'error' || s.kind === 'needsPlan' ? { kind: 'idle' } : s,
              )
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
          <TabsContent key={f.value} value={f.value} forceMount hidden={f.value !== filter}>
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

/** What every Club QR code of the club carries besides its invite: the radio channel and the club. */
type JoinParts = { channelSet: ChannelSet; club: Club | null };

const joinParts = async (api: ClubApi): Promise<JoinParts> => {
  const [channelSet, club] = await Promise.all([api.getClubChannelSet(), api.getClub()]);
  return { channelSet, club };
};

/** An invite's Club QR code: its join link, the club's name and when it stops working. */
function clubQrFor({ channelSet, club }: JoinParts, invite: Invite): ClubQr {
  // The club's name goes in the link so the invite page can say "Join <club name>".
  const target = {
    kind: 'club',
    clubId: invite.clubId,
    inviteToken: invite.token,
    ...(club ? { clubName: club.name, policy: clubLocationPolicy(club) } : {}),
  } as const;
  return {
    // The one join-link builder (@huntclub/mesh); the https form works in any camera app.
    joinUrl: encodeJoinUrl({ channelSet, target }, { form: 'web' }),
    clubName: club?.name ?? CLUB_QR_SHEET.imageLabel,
    expiresAt: invite.expiresAt,
  };
}

/** Why an invite could not be made or shown: no connection, or try again. */
const inviteFailure = (error: unknown, what: string) =>
  isOffline(error) ? NO_CONNECTION : `${what} Try again.`;

/**
 * A new member invite as a join link. Channel first, invite last: a failed key read must not
 * leave an unused invite behind.
 */
async function createInviteLink(api: ClubApi, days: number): Promise<InviteState> {
  try {
    const parts = await joinParts(api);
    const created = await api.createInvite({
      role: 'member',
      expiresAt: new Date(Date.now() + days * DAY_MS).toISOString(),
    });
    return { kind: 'ready', qr: clubQrFor(parts, created) };
  } catch (error) {
    if (error instanceof ClubApiRequestError && error.code === 'club_inactive')
      return { kind: 'needsPlan' };
    return { kind: 'error', message: inviteFailure(error, 'Could not make the invite.') };
  }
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
  invites: AsyncResult<readonly Invite[]>;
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
    invites.status === 'ready'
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
      {invites.status === 'loading' ? (
        <p className={`${formNote} flex items-center gap-2`} role="status">
          <Spinner className="size-4" />
          Loading invites…
        </p>
      ) : invites.status !== 'ready' ? (
        <Alert variant="destructive" role="alert">
          <CircleAlert aria-hidden />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            {ACTIVE_INVITES.loadFailed}
            <Button variant="outline" size="sm" onClick={invites.reload}>
              Try again
            </Button>
          </AlertDescription>
        </Alert>
      ) : live.length === 0 ? (
        <p className={formNote}>{ACTIVE_INVITES.none}</p>
      ) : (
        <ul
          className="m-0 grid list-none divide-y divide-border p-0"
          aria-label={ACTIVE_INVITES.title}
        >
          {live.map((invite) => (
            <li
              key={invite.id}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3"
            >
              <span className="grid min-w-0">
                <span className="font-medium">{MEMBER_ROLE_LABELS[invite.role]} invite</span>
                <span className={`text-label ${muted}`}>
                  {worksUntil(invite.expiresAt)} {inviteUses(invite)}
                </span>
              </span>
              <span className="flex flex-wrap items-center gap-2">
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
        onRevoked={(id) => invites.change((list) => list.filter((i) => i.id !== id))}
      />
    </section>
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
  onFullScreen: (qr: ClubQr) => void;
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
            New members scan the code in the app ({CLUB_QR_SCAN_PATH}) or with their phone camera.
            It sets up their radio and adds them to the club, for as many hunters as you send it to.
            {` ${MEMBER_SIGNS_IN} ${REMOVED_NEED_NEW_INVITE}`}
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
          {state.kind === 'needsPlan' ? (
            <Alert variant="info" role="alert">
              <Info aria-hidden />
              <AlertDescription className="grid gap-3">
                {INVITE_PLAN_NEEDED}
                <Button asChild variant="outline" className="justify-self-start">
                  <a href={pageHref('billing')}>
                    <CreditCard aria-hidden />
                    Go to Billing
                  </a>
                </Button>
              </AlertDescription>
            </Alert>
          ) : null}
          {state.kind === 'ready' ? (
            <>
              <div className="grid justify-items-center gap-2">
                <div className="w-40 rounded-md bg-white p-3">
                  <QrCode value={state.qr.joinUrl} label="Club invite QR code" />
                </div>
                <Button variant="outline" onClick={() => props.onFullScreen(state.qr)}>
                  <Maximize aria-hidden />
                  {SHOW_FULL_SCREEN}
                </Button>
              </div>
              <LabelledField label="Or send this link" hint={worksUntil(state.qr.expiresAt)}>
                {(field) => (
                  <div className="flex items-center gap-2">
                    <Input
                      {...field}
                      readOnly
                      value={state.qr.joinUrl}
                      data-testid="invite-link"
                      onFocus={(e) => e.currentTarget.select()}
                      wrapperClassName="min-w-0 flex-1"
                    />
                    <CopyButton text={state.qr.joinUrl} label={COPY_INVITE} />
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
