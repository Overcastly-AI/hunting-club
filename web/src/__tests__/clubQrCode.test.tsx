// The full-screen Club QR code (UX audit 2026-12-05, WP6): it opens from a new invite on daylight
// paper, at its top, and prints for the clubhouse.
import { decodeJoinUrl } from '@huntclub/mesh';
import { CLUB_QR_SCAN_PATH } from '@huntclub/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CLUB_QR_SHEET, CLUB_QR_SIZE } from '../components/ClubQrSheet';
import { INVITE_TITLE, SHOW_FULL_SCREEN } from '../components/inviteCopy';
import { renderSignedIn } from '../testing/app';
import { sampleData } from '../testing/fakeClubApi';
import { clubQrSheet, createInviteLink } from '../testing/roster';

/** The print stylesheet (src/print.css, imported by ui.css). */
const printCss = readFileSync(resolve(process.cwd(), 'src/print.css'), 'utf8');

describe('Invites on the web admin: the full-screen Club QR code: opening', () => {
  it('opens from a new invite at 320 px or more, on daylight paper, with the app steps and the expiry', async () => {
    await renderSignedIn(sampleData(), '#/roster');
    const dialog = await createInviteLink();
    // The invite Dialog says where members scan, and never names a radio channel.
    expect(within(dialog).getByText(new RegExp(CLUB_QR_SCAN_PATH))).toBeTruthy();
    expect(dialog.textContent).not.toMatch(/channel/i);
    const link = (await screen.findByTestId<HTMLInputElement>('invite-link')).value;
    fireEvent.click(within(dialog).getByRole('button', { name: SHOW_FULL_SCREEN }));
    const sheet = await clubQrSheet();
    // A bright white sheet whatever the admin's theme, marked as the page's printout.
    expect(sheet.getAttribute('data-theme')).toBe('light');
    expect(sheet.hasAttribute('data-print-sheet')).toBe(true);
    // The code fits the window's width and height (measured in Chromium: web/scripts/qr-check.ts).
    const qr = within(sheet).getByTestId('club-qr-full');
    expect(qr.getAttribute('class')).toBe(CLUB_QR_SIZE);
    expect(within(qr).getByRole('img', { name: CLUB_QR_SHEET.imageLabel })).toBeTruthy();
    // Beside the code: who it lets in (every Club QR code is open, with no approval step).
    expect(qr.nextElementSibling?.textContent).toBe(CLUB_QR_SHEET.joinPolicy);
    expect(within(sheet).getByText(`Go to ${CLUB_QR_SCAN_PATH}.`)).toBeTruthy();
    expect(within(sheet).getByText(/Works until /)).toBeTruthy();
    // The same invite: no second one is made to show it.
    expect(decodeJoinUrl(link).target).toMatchObject({ kind: 'club' });
    // Done goes back to the invite Dialog.
    fireEvent.click(within(sheet).getByRole('button', { name: CLUB_QR_SHEET.done }));
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: sampleData().club!.name })).toBeNull(),
    );
    expect(screen.getByRole('dialog', { name: INVITE_TITLE })).toBeTruthy();
  });

  // UAT 2026-12-05 (iPhone SE, iPhone 15 on its side): focus landed on Print, near the foot,
  // and the sheet opened scrolled down to it, past the club's name and the top of the code.
  it("opens at its top: focus on the club's name, not on Print", async () => {
    await renderSignedIn(sampleData(), '#/roster');
    const dialog = await createInviteLink();
    fireEvent.click(await within(dialog).findByRole('button', { name: SHOW_FULL_SCREEN }));
    const sheet = await clubQrSheet();
    const title = within(sheet).getByRole('heading', { name: sampleData().club!.name });
    expect(document.activeElement).toBe(title);
    expect(title.tabIndex).toBe(-1);
    expect(sheet.scrollTop).toBe(0);
    expect(document.activeElement).not.toBe(
      within(sheet).getByRole('button', { name: CLUB_QR_SHEET.print }),
    );
  });
});

describe('Invites on the web admin: the full-screen Club QR code: printing', () => {
  it('prints for the clubhouse: the browser prints, and the print stylesheet keeps only the sheet', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    await renderSignedIn(sampleData(), '#/roster');
    const dialog = await createInviteLink();
    fireEvent.click(await within(dialog).findByRole('button', { name: SHOW_FULL_SCREEN }));
    const sheet = await clubQrSheet();
    const button = within(sheet).getByRole('button', { name: CLUB_QR_SHEET.print });
    fireEvent.click(button);
    expect(print).toHaveBeenCalledTimes(1);
    // The buttons are left off the paper; the club name, code and expiry stay.
    expect(button.parentElement!.className).toContain('print:hidden');
    // print.css: only the open sheet prints, everything else is taken out of the page.
    expect(printCss).toContain('@media print');
    expect(printCss).toMatch(/\[data-print-sheet\]\[open\]\s*\{[^}]*visibility: visible/);
    expect(printCss).toMatch(/display: none !important/);
    // Tokens only: no colour is written into the stylesheet.
    expect(printCss).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(|hsl\(/i);
  });
});
