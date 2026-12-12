// The club's invite (a Club QR code and its join link), made in one Dialog: from the Members
// page's Invite members and from Club settings' Make a Club QR code (UI Director A13: it opens
// the code where it is asked for, never a trip to another page). Also how an invite already made
// becomes its Club QR code again (Members' Active invites).
import type { ChannelSet, encodeJoinUrl } from '@huntclub/mesh';
import { SHARE_INVITE } from '@huntclub/shared/shareLinks';
import {
  type Club,
  CLUB_QR_SCAN_PATH,
  ClubApiRequestError,
  clubLocationPolicy,
  DAY_MS,
  errorText,
  type Invite,
  INVITE_DAYS,
  pluralize,
  requestFailedMessage,
} from '@huntclub/shared';
import { Alert, AlertDescription } from '@huntclub/ui/components/alert';
import { Button } from '@huntclub/ui/components/button';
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
import { CircleAlert, CreditCard, Info, Link2, Maximize } from 'lucide-react';
import { ShareButton } from './ShareButton';
import { useState, type ReactNode } from 'react';
import type { ClubApi } from '../api/types';
import { pageHref } from '../shell/routes';
import { CLUB_QR_SHEET, ClubQrSheet, worksUntil, type ClubQr } from './ClubQrSheet';
import { CopyButton } from './CopyButton';
import { formNote } from './formText';
import { LabelledField } from './LabelledField';
import { loadQrEncoder, QrCode } from './QrCode';

/** How long a new member invite can stay valid, in days (the shared choices; the first is offered). */
type InviteDays = (typeof INVITE_DAYS)[number];

/** The invite: nothing is made until the admin asks (`idle`), then busy, then the link. */
type InviteState =
  | { kind: 'idle' }
  | { kind: 'busy' }
  | { kind: 'error'; message: string }
  /** The club service refused it: no open club plan, so nobody could join with it. */
  | { kind: 'needsPlan' }
  | { kind: 'ready'; qr: ClubQr };

/** The Members page's header button and the dialog it opens: the club's one invite path. */
export const INVITE_TITLE = 'Invite members';

/** The dialog's button that makes the invite. */
export const CREATE_INVITE = 'Create invite link';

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

/** The copy button's word: what it copies. */
export const COPY_INVITE = 'Copy invite link';

/**
 * The invite Dialog (480): how long the link works and Create invite link; then the QR code (160
 * on white) and the link in a read-only Input with Copy, and when it stops working. Done closes.
 */
function InviteDialog(props: {
  trigger: ReactNode;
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
      <DialogTrigger asChild>{props.trigger}</DialogTrigger>
      <DialogContent className="max-w-dialog">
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
                  wrapperClassName="relative max-w-tag"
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
                <div className="flex flex-wrap justify-center gap-2">
                  <Button variant="outline" onClick={() => props.onFullScreen(state.qr)}>
                    <Maximize aria-hidden />
                    {SHOW_FULL_SCREEN}
                  </Button>
                  {/* The phone's (or computer's) own share sheet, where the browser has one. */}
                  <ShareButton
                    label={SHARE_INVITE.action}
                    data={{
                      title: SHARE_INVITE.title(state.qr.clubName),
                      text: SHARE_INVITE.text(state.qr.clubName),
                      url: state.qr.joinUrl,
                    }}
                  />
                </div>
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
