// The club's invite (a Club QR code and its join link), made in one Dialog: from the Members
// page's Invite members and from Club settings' Make a Club QR code (UI Director A13: it opens
// the code where it is asked for, never a trip to another page). Also how an invite already made
// becomes its Club QR code again (Members' Active invites).
import type { ChannelSet, encodeJoinUrl } from '@huntclub/mesh';
import {
  type Club,
  ClubApiRequestError,
  clubLocationPolicy,
  DAY_MS,
  errorText,
  type Invite,
  INVITE_DAYS,
  requestFailedMessage,
} from '@huntclub/shared';
import { useState, type ReactNode } from 'react';
import type { ClubApi } from '../api/types';
import { CLUB_QR_SHEET, ClubQrSheet, type ClubQr } from './ClubQrSheet';
import { InviteDialog, type InviteDays, type InviteState } from './InviteDialog';
import { loadQrEncoder } from './QrCode';

/** What every Club QR code of the club carries besides its invite: the radio channel and the club. */
/** What an invite's link is made from, with the join-link builder (the mesh codec). */
export type JoinParts = {
  channelSet: ChannelSet;
  club: Club | null;
  encodeJoinUrl: typeof encodeJoinUrl;
};

/**
 * The club's channel and details, and the codes they make: the mesh codec and the QR encoder load
 * here, with the first invite, never with the page.
 */
export const joinParts = async (api: ClubApi): Promise<JoinParts> => {
  const [channelSet, club, mesh] = await Promise.all([
    api.getClubChannelSet(),
    api.getClub(),
    import('@huntclub/mesh'),
    loadQrEncoder(),
  ]);
  return { channelSet, club, encodeJoinUrl: mesh.encodeJoinUrl };
};

/** An invite's Club QR code: its join link, the club's name and when it stops working. */
export function clubQrFor({ channelSet, club, encodeJoinUrl }: JoinParts, invite: Invite): ClubQr {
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

/** Why an invite could not be made or shown (`happened`): no connection, or try again. */
export const inviteFailure = (error: unknown, happened: string) =>
  requestFailedMessage(errorText(happened), error);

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

/**
 * The invite Dialog opened by `trigger` (a DialogTrigger child): nothing is made until Create
 * invite link (never by an effect, which could run twice and leave unused invites behind); a
 * failed invite starts over next time, a made one stays to share again. `onMade`: an invite was
 * made (the Members page lists it).
 */
export function ClubInvite(props: { api: ClubApi; trigger: ReactNode; onMade?: () => void }) {
  const [invite, setInvite] = useState<InviteState>({ kind: 'idle' });
  const [days, setDays] = useState<InviteDays>(INVITE_DAYS[0]);
  // The Club QR code shown over the whole window (Show full screen).
  const [shown, setShown] = useState<ClubQr | null>(null);
  const make = () => {
    setInvite({ kind: 'busy' });
    void createInviteLink(props.api, days).then((made) => {
      setInvite(made);
      if (made.kind === 'ready') props.onMade?.();
    });
  };
  return (
    <>
      <InviteDialog
        trigger={props.trigger}
        state={invite}
        days={days}
        onDays={setDays}
        onCreate={make}
        onFullScreen={setShown}
        onClose={() =>
          setInvite((s) => (s.kind === 'error' || s.kind === 'needsPlan' ? { kind: 'idle' } : s))
        }
      />
      <ClubQrSheet qr={shown} onClose={() => setShown(null)} />
    </>
  );
}
