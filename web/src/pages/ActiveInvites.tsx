import {
  isLiveInvite,
  MEMBER_ROLE_LABELS,
  memberActionProblem,
  pluralize,
  type Invite,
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
import { Button } from '@huntclub/ui/components/button';
import { Spinner } from '@huntclub/ui/components/spinner';
import { CircleAlert, QrCode as QrIcon, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { ClubApi } from '../api/types';
import { BusyButton } from '../components/BusyButton';
import { clubQrFor, inviteFailure, joinParts } from '../components/ClubInvite';
import { worksUntil, type ClubQr } from '../components/ClubQrSheet';
import { FormError } from '../components/FormError';
import { formNote } from '../components/formText';
import { Loading } from '../components/Loading';
import { filledShape, LineShape } from '../components/shapes';
import { useToast } from '../components/Toasts';
import { useBusyAction } from '../components/useBusyAction';
import { isLoading, type AsyncResult } from '../components/useAsync';
import { formatDate } from '../format';
import { ACTIVE_INVITES } from './rosterCopy';

/** The active invites' list, a row of it, and the row's buttons (the rows and their shape). */
const INVITE_LIST = 'm-0 grid list-none divide-y divide-border p-0';
const INVITE_ROW = 'flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3';
const INVITE_ACTIVE_ROWS = 2;
const INVITE_ACTIONS = 'flex flex-wrap items-center gap-2';

/** "Not used yet.", "Used 3 times." or, with a limit, "1 of 5 uses." */
function inviteUses(invite: Invite): string {
  if (invite.maxUses !== undefined) return `${invite.uses} of ${pluralize(invite.maxUses, 'use')}.`;
  return invite.uses === 0 ? 'Not used yet.' : `Used ${pluralize(invite.uses, 'time')}.`;
}

/** An invite as its buttons name it: "member invite until Dec 19, 2026". */
const inviteName = (invite: Invite) =>
  `${MEMBER_ROLE_LABELS[invite.role].toLowerCase()} invite until ${formatDate(invite.expiresAt)}`;

/** The invites someone could still join with (shared isLiveInvite), soonest to stop first. */
function liveInvites(invites: AsyncResult<readonly Invite[] | null>, now: number) {
  return invites.status === 'ready' && invites.value
    ? invites.value
        .filter((invite) => isLiveInvite(invite, now))
        .sort((a, b) => Date.parse(a.expiresAt) - Date.parse(b.expiresAt))
    : [];
}

interface ActiveInvitesProps {
  api: ClubApi;
  invites: AsyncResult<readonly Invite[] | null>;
  onShow: (qr: ClubQr) => void;
}

/** Show QR code: which invite's code is on its way, and why the last one could not be shown. */
function useShowInvite(props: ActiveInvitesProps) {
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const show = (invite: Invite) => {
    setBusy(invite.id);
    setFailed(null);
    joinParts(props.api)
      .then((parts) => props.onShow(clubQrFor(parts, invite)))
      .catch((error: unknown) => setFailed(inviteFailure(error, 'Could not show the QR code.')))
      .finally(() => setBusy(null));
  };
  return { busy, failed, show };
}

/**
 * The invites someone could still join with, soonest to stop first, each with Show QR code: the
 * Club QR code again, full screen, without making a new invite.
 */
export function ActiveInvites(props: ActiveInvitesProps) {
  const { invites } = props;
  const [now] = useState(() => Date.now());
  const { busy, failed, show } = useShowInvite(props);
  // The invite whose Revoke asks to confirm.
  const [revoking, setRevoking] = useState<Invite | null>(null);
  return (
    <section
      aria-labelledby="active-invites"
      aria-busy={isLoading(invites) || undefined}
      className="grid gap-3"
    >
      <h2 id="active-invites" className="m-0 text-title">
        {ACTIVE_INVITES.title}
      </h2>
      <InviteList
        invites={invites}
        live={liveInvites(invites, now)}
        busy={busy}
        onShow={show}
        onRevoke={setRevoking}
      />
      <FormError>{failed}</FormError>
      <RevokeInviteDialog
        api={props.api}
        invite={revoking}
        onClose={() => setRevoking(null)}
        onRevoked={(id) => invites.change((list) => list?.filter((i) => i.id !== id) ?? null)}
      />
    </section>
  );
}

/** The list as it stands: loading (its shape), failed (Try again), none yet, or its rows. */
function InviteList(props: {
  invites: AsyncResult<readonly Invite[] | null>;
  live: readonly Invite[];
  busy: string | null;
  onShow: (invite: Invite) => void;
  onRevoke: (invite: Invite) => void;
}) {
  const { invites, live } = props;
  if (invites.status === 'loading' || (invites.status === 'ready' && !invites.value))
    return <Loading label={ACTIVE_INVITES.loading} shape={<InviteRowsShape />} />;
  if (invites.status !== 'ready')
    return (
      <Alert variant="destructive" role="alert">
        <CircleAlert aria-hidden />
        <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
          {invites.status === 'error' ? invites.message : ACTIVE_INVITES.loadFailed}
          <Button variant="outline" size="sm" onClick={invites.reload}>
            Try again
          </Button>
        </AlertDescription>
      </Alert>
    );
  if (live.length === 0) return <p className={formNote}>{ACTIVE_INVITES.none}</p>;
  return (
    <ul className={INVITE_LIST} aria-label={ACTIVE_INVITES.title}>
      {live.map((invite) => (
        <InviteRow
          key={invite.id}
          invite={invite}
          busy={props.busy}
          onShow={props.onShow}
          onRevoke={props.onRevoke}
        />
      ))}
    </ul>
  );
}

/** One invite: what it is, until when and its uses, then Show QR code and Revoke. */
function InviteRow(props: {
  invite: Invite;
  busy: string | null;
  onShow: (invite: Invite) => void;
  onRevoke: (invite: Invite) => void;
}) {
  const { invite, busy } = props;
  return (
    <li className={INVITE_ROW}>
      <span className="grid min-w-0">
        <span className="font-medium">{MEMBER_ROLE_LABELS[invite.role]} invite</span>
        <span className="text-label text-muted-foreground">
          {worksUntil(invite.expiresAt)} {inviteUses(invite)}
        </span>
      </span>
      <span className={INVITE_ACTIONS}>
        <Button
          variant="outline"
          disabled={busy !== null}
          aria-label={`${ACTIVE_INVITES.show}, ${inviteName(invite)}`}
          onClick={() => props.onShow(invite)}
        >
          {busy === invite.id ? <Spinner className="size-4" /> : <QrIcon aria-hidden />}
          {ACTIVE_INVITES.show}
        </Button>
        <Button
          variant="outline"
          className="border-destructive text-destructive"
          aria-label={`${ACTIVE_INVITES.revoke}, ${inviteName(invite)}`}
          onClick={() => props.onRevoke(invite)}
        >
          <Trash2 aria-hidden />
          {ACTIVE_INVITES.revoke}
        </Button>
      </span>
    </li>
  );
}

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

/** Revoke (A11): a decision, then the invite is gone from the club and from Active invites. */
function RevokeInviteDialog(props: {
  api: ClubApi;
  invite: Invite | null;
  onClose: () => void;
  onRevoked: (inviteId: string) => void;
}) {
  const { invite } = props;
  const toast = useToast();
  const { busy, failed, run, dismiss } = useBusyAction();
  const revoke = async () => {
    if (!invite) return;
    await run(async () => {
      await props.api.revokeInvite(invite.id);
      props.onRevoked(invite.id);
      toast({ tone: 'success', title: ACTIVE_INVITES.revoked });
      props.onClose();
    }, memberActionProblem);
  };
  return (
    <AlertDialog
      open={invite !== null}
      onOpenChange={(open) => (open ? undefined : dismiss(props.onClose))}
    >
      <AlertDialogContent className="max-w-dialog">
        <AlertDialogHeader>
          <AlertDialogTitle>{ACTIVE_INVITES.revokeTitle}</AlertDialogTitle>
        </AlertDialogHeader>
        {invite ? (
          <p className={formNote}>
            {worksUntil(invite.expiresAt)} {inviteUses(invite)}
          </p>
        ) : null}
        <FormError>{failed}</FormError>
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
