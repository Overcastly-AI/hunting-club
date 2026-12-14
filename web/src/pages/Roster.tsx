import {
  ADMIN_PAGES,
  pluralize,
  type Invite,
  type Member,
  NO_RADIO_PAIRED,
} from '@huntclub/shared';
import { Button } from '@huntclub/ui/components/button';
import { UserPlus } from 'lucide-react';
import { useState } from 'react';
import type { ClubApi } from '../api/types';
import { ClubInvite } from '../components/ClubInvite';
import { INVITE_TITLE } from '../components/inviteCopy';
import { ClubQrSheet, type ClubQr } from '../components/ClubQrSheet';
import { formNote } from '../components/formText';
import { Loadable } from '../components/Loadable';
import { Page } from '../components/Page';
import { QUERIES } from '../components/queryCache';
import { isOffline, useAsync } from '../components/useAsync';
import { useMyMembership } from '../signedInUser';
import { ActiveInvites } from './ActiveInvites';
import { MemberActions } from './MemberActions';
import type { MemberAction } from './rosterActions';
import { ONLY_ADMINS_INVITE } from './rosterCopy';
import { Members } from './RosterMembers';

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

/** The roster, who is reading it, and (for an admin) the club's invites. */
function useRoster(api: ClubApi) {
  const members = useAsync(() => api.listMembers(), [api], {
    keepLastOn: isOffline,
    cache: QUERIES.members,
    what: 'the members',
  });
  // Only admins invite: anyone else is never offered it (the club API would refuse them).
  const me = useMyMembership(members.status === 'ready' ? members.value : undefined);
  const admin = me?.role === 'admin';
  // Invites are listed for admins only: anyone else's list is refused by the club API. Before
  // the role is known there is no list (null), never an empty one: the admin's own list then
  // loads behind its shape, not behind "No active invites" (useAsync keeps the last value).
  const invites = useAsync<readonly Invite[] | null>(
    () => (admin ? api.listInvites() : Promise.resolve(null)),
    [api, admin],
    { keepLastOn: isOffline, what: 'the invites', ...(admin ? { cache: QUERIES.invites } : {}) },
  );
  /** A member as the club now has them (null: removed), shown at once. */
  const memberChanged = (userId: string, member: Member | null) => {
    members.change((list) =>
      member
        ? list.map((m) => (m.userId === userId ? member : m))
        : list.filter((m) => m.userId !== userId),
    );
  };
  return { members, me, admin, invites, memberChanged };
}

/**
 * Members, their roles and radios (redesign spec 6.6). The header's "Invite members" opens the
 * invite Dialog: the club's QR code and link. There is no second invite button or card.
 */
export function Roster(props: { api: ClubApi }) {
  const { members, me, admin, invites, memberChanged } = useRoster(props.api);
  // The Club QR code shown over the whole window (Show full screen, or an active invite's).
  const [shown, setShown] = useState<ClubQr | null>(null);
  // A member's sheet or action dialog, opened from their row (admins only).
  const [action, setAction] = useState<MemberAction | null>(null);
  const ready = members.status === 'ready';
  return (
    <Page
      title={ADMIN_PAGES.roster}
      description={ready ? rosterTally(members.value) : undefined}
      // Invites need a club and an admin: only offered once the roster says who you are.
      actions={ready && admin ? <InviteMembers api={props.api} onMade={invites.reload} /> : null}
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
                noRadio={NO_RADIO_PAIRED}
                action={action}
                onOpen={setAction}
                onClose={() => setAction(null)}
                onChanged={memberChanged}
                onStale={members.reload}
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

/** The header's Invite members: the invite Dialog (the club's QR code and link). */
function InviteMembers(props: { api: ClubApi; onMade: () => void }) {
  return (
    <ClubInvite
      api={props.api}
      onMade={props.onMade}
      trigger={
        <Button>
          <UserPlus aria-hidden />
          {INVITE_TITLE}
        </Button>
      }
    />
  );
}
