// The invite Dialog's view (ClubInvite holds what it does): how long the link works, Create invite
// link, and what came of it (making, failed, no club plan, or the code and its link).
import { SHARE_INVITE } from '@huntclub/shared/shareLinks';
import { CLUB_QR_SCAN_PATH, INVITE_DAYS, pluralize } from '@huntclub/shared';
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
import { NativeSelect, NativeSelectOption } from '@huntclub/ui/components/native-select';
import { Spinner } from '@huntclub/ui/components/spinner';
import { CircleAlert, CreditCard, Info, Link2, Maximize } from 'lucide-react';
import type { ReactNode } from 'react';
import { pageHref } from '../shell/routes';
import { worksUntil, type ClubQr } from './ClubQrSheet';
import { CopyField } from './CopyField';
import { formNote } from './formText';
import {
  COPY_INVITE,
  CREATE_INVITE,
  INVITE_PLAN_NEEDED,
  INVITE_TITLE,
  MEMBER_SIGNS_IN,
  REMOVED_NEED_NEW_INVITE,
  SHOW_FULL_SCREEN,
} from './inviteCopy';
import { LabelledField } from './LabelledField';
import { QrCode } from './QrCode';
import { ShareButton } from './ShareButton';

/** How long a new member invite can stay valid, in days (the shared choices; the first is offered). */
export type InviteDays = (typeof INVITE_DAYS)[number];

/** The invite: nothing is made until the admin asks (`idle`), then busy, then the link. */
export type InviteState =
  | { kind: 'idle' }
  | { kind: 'busy' }
  | { kind: 'error'; message: string }
  /** The club service refused it: no open club plan, so nobody could join with it. */
  | { kind: 'needsPlan' }
  | { kind: 'ready'; qr: ClubQr };

interface InviteDialogProps {
  trigger: ReactNode;
  state: InviteState;
  days: InviteDays;
  onDays: (days: InviteDays) => void;
  onCreate: () => void;
  onFullScreen: (qr: ClubQr) => void;
  onClose: () => void;
}

/**
 * The invite Dialog (480): how long the link works and Create invite link; then the QR code (160
 * on white) and the link in a read-only Input with Copy, and when it stops working. Done closes.
 */
export function InviteDialog(props: InviteDialogProps) {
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
            <DaysField days={props.days} onDays={props.onDays} />
          ) : null}
          <InviteStep state={state} onCreate={props.onCreate} onFullScreen={props.onFullScreen} />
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

/** How long the link works. */
function DaysField(props: { days: InviteDays; onDays: (days: InviteDays) => void }) {
  return (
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
  );
}

/** Where the invite is: Create invite link, making it, why it failed, or the made invite. */
function InviteStep(props: {
  state: InviteState;
  onCreate: () => void;
  onFullScreen: (qr: ClubQr) => void;
}) {
  const { state } = props;
  switch (state.kind) {
    case 'idle':
      return (
        <Button className="justify-self-start" onClick={props.onCreate}>
          <Link2 aria-hidden />
          {CREATE_INVITE}
        </Button>
      );
    case 'busy':
      return (
        <p className={`${formNote} flex items-center gap-2`} role="status">
          <Spinner className="size-4" />
          Making invite…
        </p>
      );
    case 'error':
      return (
        <Alert variant="destructive" role="alert">
          <CircleAlert aria-hidden />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            {state.message}
            <Button variant="outline" size="sm" onClick={props.onCreate}>
              Try again
            </Button>
          </AlertDescription>
        </Alert>
      );
    case 'needsPlan':
      return <PlanNeeded />;
    case 'ready':
      return <MadeInvite qr={state.qr} onFullScreen={props.onFullScreen} />;
  }
}

/** No open club plan: nobody could join, so Billing first. */
function PlanNeeded() {
  return (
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
  );
}

/** The made invite: its code, Show full screen and Share, and its link to copy. */
function MadeInvite(props: { qr: ClubQr; onFullScreen: (qr: ClubQr) => void }) {
  const { qr } = props;
  return (
    <>
      <div className="grid justify-items-center gap-2">
        <div className="w-40 rounded-md bg-qr-plate p-3">
          <QrCode value={qr.joinUrl} label="Club invite QR code" />
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <Button variant="outline" onClick={() => props.onFullScreen(qr)}>
            <Maximize aria-hidden />
            {SHOW_FULL_SCREEN}
          </Button>
          {/* The phone's (or computer's) own share sheet, where the browser has one. */}
          <ShareButton
            label={SHARE_INVITE.action}
            data={{
              title: SHARE_INVITE.title(qr.clubName),
              text: SHARE_INVITE.text(qr.clubName),
              url: qr.joinUrl,
            }}
          />
        </div>
      </div>
      <CopyField
        label="Or send this link"
        hint={worksUntil(qr.expiresAt)}
        value={qr.joinUrl}
        copyLabel={COPY_INVITE}
        testId="invite-link"
      />
    </>
  );
}
