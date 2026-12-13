import { APP_NAME, CLUB_QR_SCAN_PATH } from '@huntclub/shared';
import { Button } from '@huntclub/ui/components/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@huntclub/ui/components/dialog';
import { INITIAL_FOCUS } from '@huntclub/ui/lib/focus';
import { focusRing } from '@huntclub/ui/lib/styles';
import { cn } from '@huntclub/ui/lib/utils';
import { Printer } from 'lucide-react';
import { formatDate } from '../format';
import { QrCode } from './QrCode';

/** A Club QR code to show: the invite's join link, the club it joins and when it stops working. */
export interface ClubQr {
  joinUrl: string;
  clubName: string;
  expiresAt: string;
}

/** The sheet's words (the scan path is the app's own, from @huntclub/shared). */
export const CLUB_QR_SHEET = {
  lede: 'Scan to join the club',
  steps: [
    `Open ${APP_NAME} on your phone.`,
    `Go to ${CLUB_QR_SCAN_PATH}.`,
    'Point the camera at this code.',
  ],
  noApp: 'No app yet? Scan with your phone camera to get it.',
  imageLabel: 'Club QR code',
  // UI review 2026-12-08: say beside the code who gets in. Every Club QR code is open (SPEC
  // "Members scan the Club QR code": the invite adds them, no admin approval step exists).
  joinPolicy: 'Open to anyone with this code: they join at once, no approval needed.',
  print: 'Print for the clubhouse',
  done: 'Done',
} as const;

/**
 * The code's width: as large as fits the window's width and height at once (the smaller of the
 * two, less the name above it), so the whole code scans without scrolling on a short phone or one
 * on its side; on a tall window 28rem at most and 20rem at least (the steps stay in view).
 */
export const CLUB_QR_SIZE =
  'w-[min(var(--container-form),max(var(--container-hint),calc(100dvh-22rem)),calc(100vw-3rem),calc(100dvh-10rem))] print:w-[120mm]';

/** "Works until Dec 12, 2026." */
export const worksUntil = (expiresAt: string) => `Works until ${formatDate(expiresAt)}.`;

/**
 * The Club QR code as a notice for the clubhouse wall: the whole window on daylight paper (a
 * bright white screen scans best from a phone at arm's length, whatever theme the admin uses),
 * the club's name, the code at 320 px or more, who it lets in (open: no approval), the three steps a member takes in the app, and
 * when it stops working. Print for the clubhouse prints only this sheet, on one page
 * (print.css). It opens at its top, focus on the club's name (not Print, near its foot), the code
 * fitting the window (`CLUB_QR_SIZE`). Open while `qr` is set; `onClose` clears it.
 */
export function ClubQrSheet(props: { qr: ClubQr | null; onClose: () => void }) {
  const { qr } = props;
  return (
    <Dialog open={qr !== null} onOpenChange={(open) => (open ? undefined : props.onClose())}>
      {qr ? (
        <DialogContent
          data-theme="light"
          data-print-sheet=""
          showCloseButton={false}
          className="m-0 h-dvh max-h-none w-full max-w-none rounded-none border-0 border-t-8 border-primary bg-card text-foreground shadow-none print:h-auto print:border-t-0"
        >
          <div className="mx-auto grid w-full max-w-column justify-items-center gap-5 text-center print:max-w-none print:gap-8">
            <div className="grid gap-1">
              <DialogTitle
                tabIndex={-1}
                {...{ [INITIAL_FOCUS]: '' }}
                className={cn(
                  'm-0 rounded-sm text-headline text-balance print:text-display',
                  focusRing,
                )}
              >
                {qr.clubName}
              </DialogTitle>
              <DialogDescription className="m-0 text-lede text-muted-foreground print:text-foreground">
                {CLUB_QR_SHEET.lede}
              </DialogDescription>
            </div>
            <div data-testid="club-qr-full" className={CLUB_QR_SIZE}>
              <QrCode value={qr.joinUrl} label={CLUB_QR_SHEET.imageLabel} />
            </div>
            <SheetSteps expiresAt={qr.expiresAt} />
          </div>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}

/** Under the code: who it lets in, the member's steps, when it stops working, Print and Done. */
function SheetSteps(props: { expiresAt: string }) {
  return (
    <>
      <p data-slot="club-qr-join-policy" className="m-0 text-body font-semibold text-balance">
        {CLUB_QR_SHEET.joinPolicy}
      </p>
      <ol className="m-0 grid list-decimal gap-1 ps-6 text-left text-body print:text-lede">
        {CLUB_QR_SHEET.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <p className="m-0 text-body text-muted-foreground print:text-foreground">
        {CLUB_QR_SHEET.noApp} {worksUntil(props.expiresAt)}
      </p>
      <div className="flex flex-wrap justify-center gap-2 print:hidden">
        <Button variant="outline" onClick={() => window.print()}>
          <Printer aria-hidden />
          {CLUB_QR_SHEET.print}
        </Button>
        <DialogClose asChild>
          <Button>{CLUB_QR_SHEET.done}</Button>
        </DialogClose>
      </div>
    </>
  );
}
