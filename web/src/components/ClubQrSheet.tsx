import { APP_NAME, CLUB_QR_SCAN_PATH } from '@huntclub/shared';
import { Button } from '@huntclub/ui/components/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@huntclub/ui/components/dialog';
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
  print: 'Print for the clubhouse',
  done: 'Done',
} as const;

/** "Works until Dec 12, 2026." */
export const worksUntil = (expiresAt: string) => `Works until ${formatDate(expiresAt)}.`;

/**
 * The Club QR code as a notice for the clubhouse wall: the whole window on daylight paper (a
 * bright white screen scans best from a phone at arm's length, whatever theme the admin uses),
 * the club's name, the code at 320 px or more, the three steps a member takes in the app, and
 * when it stops working. Print for the clubhouse prints only this sheet, on one page
 * (print.css). Open while `qr` is set; `onClose` clears it.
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
          <div className="mx-auto grid w-full max-w-[36rem] justify-items-center gap-5 text-center print:max-w-none print:gap-8">
            <div className="grid gap-1">
              <DialogTitle className="m-0 text-headline text-balance print:text-display">
                {qr.clubName}
              </DialogTitle>
              <DialogDescription className="m-0 text-lede text-muted-foreground print:text-foreground">
                {CLUB_QR_SHEET.lede}
              </DialogDescription>
            </div>
            <div
              data-testid="club-qr-full"
              className="w-80 sm:w-[min(28rem,calc(100dvh-22rem))] sm:min-w-80 print:w-[120mm]"
            >
              <QrCode value={qr.joinUrl} label={CLUB_QR_SHEET.imageLabel} />
            </div>
            <ol className="m-0 grid list-decimal gap-1 ps-6 text-left text-body print:text-lede">
              {CLUB_QR_SHEET.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            <p className="m-0 text-body text-muted-foreground print:text-foreground">
              {CLUB_QR_SHEET.noApp} {worksUntil(qr.expiresAt)}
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
          </div>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
