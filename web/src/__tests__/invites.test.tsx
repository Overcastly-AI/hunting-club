// Inviting members from the web admin (UX audit 2026-12-05, WP6): only admins are offered it,
// a new club's home asks for its first hunters, the Club QR code goes full screen and prints
// for the clubhouse, and the invites still open are listed again.
import { decodeJoinUrl } from '@huntclub/mesh';
import { CLUB_MAP_PACK_ON_PHONES, CLUB_QR_SCAN_PATH, DAY_MS, type Invite } from '@huntclub/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { APP_NAME } from '@huntclub/shared/app';
import { SHARE_INVITE } from '@huntclub/shared/shareLinks';
import { CLUB_QR_SHEET, CLUB_QR_SIZE } from '../components/ClubQrSheet';
import { SHARE_FAILED } from '../components/ShareButton';
import { ACTIVE_INVITES, NO_OTHER_MEMBERS, ONLY_ADMINS_INVITE } from '../pages/rosterCopy';
import {
  INVITE_PLAN_NEEDED,
  INVITE_TITLE,
  MEMBER_SIGNS_IN,
  REMOVED_NEED_NEW_INVITE,
  SHOW_FULL_SCREEN,
} from '../components/inviteCopy';
import { renderSignedIn } from '../testing/app';
import { asMember, fakeClubClient, sampleData } from '../testing/fakeClubApi';
import type { MemoryClubData } from '@huntclub/shared/testing';
import { openBuildDialog } from '../testing/mapPacks';
import { needsYou } from '../testing/needsYou';
import { createInviteLink } from '../testing/roster';

const iso = (ms: number) => new Date(ms).toISOString();

/** The print stylesheet (src/print.css, imported by ui.css). */
const printCss = readFileSync(resolve(process.cwd(), 'src/print.css'), 'utf8');

/** An invite of the sample club, open for `days` from now (negative: expired). */
function invite(n: number, days: number, over: Partial<Invite> = {}): Invite {
  const now = Date.now();
  return {
    id: `7b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d${String(n).padStart(2, '0')}`,
    clubId: sampleData().club!.id,
    token: String(n).padStart(2, '0').repeat(16),
    role: 'member',
    uses: 0,
    expiresAt: iso(now + days * DAY_MS),
    createdAt: iso(now),
    updatedAt: iso(now),
    ...over,
  };
}

/** The sample club with the signed-in person (Dale) a member, and Ruth its admin. */
function memberWithAdmin(): MemoryClubData {
  const data = asMember(sampleData());
  data.members[1] = { ...data.members[1]!, role: 'admin' };
  return data;
}

/** The Active invites list's rows, as their text. */
const activeRows = async () =>
  within(await screen.findByRole('list', { name: ACTIVE_INVITES.title }))
    .getAllByRole('listitem')
    .map((row) => row.textContent);

/** The full-screen Club QR sheet, once it shows. */
const clubQrSheet = () => screen.findByRole('dialog', { name: sampleData().club!.name });

describe('Invites on the web admin', () => {
  it('never offers a member Invite members, says only admins can, and asks the API for no invite or key', async () => {
    const data = memberWithAdmin();
    const client = fakeClubClient(data);
    const listInvites = vi.spyOn(client, 'listInvites');
    const getClubSecret = vi.spyOn(client, 'getClubSecret');
    await renderSignedIn(data, '#/roster', client);
    expect(await screen.findByText(ONLY_ADMINS_INVITE)).toBeTruthy();
    expect(screen.queryByRole('button', { name: INVITE_TITLE })).toBeNull();
    expect(screen.queryByRole('heading', { name: ACTIVE_INVITES.title })).toBeNull();
    expect(listInvites).not.toHaveBeenCalled();
    expect(getClubSecret).not.toHaveBeenCalled();
  });

  it('offers an admin Invite members, with no only-admins line', async () => {
    await renderSignedIn(sampleData(), '#/roster');
    expect(await screen.findByRole('button', { name: INVITE_TITLE })).toBeTruthy();
    expect(screen.queryByText(ONLY_ADMINS_INVITE)).toBeNull();
  });

  it('asks the admin of a club with nobody else to invite their first hunters, linking to the roster', async () => {
    const data = sampleData();
    data.members = [data.members[0]!];
    await renderSignedIn(data);
    expect(await needsYou()).toContainEqual({
      text: `Invite your first hunters${`Make the Club QR code. Members scan it in the app: ${CLUB_QR_SCAN_PATH}.`}`,
      to: '#/roster',
    });
  });

  it('drops the first-hunters to-do once the club has members', async () => {
    await renderSignedIn(sampleData());
    const rows = await needsYou();
    expect(rows.some((row) => row.text?.startsWith('Invite your first hunters'))).toBe(false);
  });

  it('tells an admin alone on the roster where members scan the Club QR code', async () => {
    const data = sampleData();
    data.members = [data.members[0]!];
    await renderSignedIn(data, '#/roster');
    expect(await screen.findByText(NO_OTHER_MEMBERS.line)).toBeTruthy();
    expect(NO_OTHER_MEMBERS.line).toContain(CLUB_QR_SCAN_PATH);
  });

  describe('the full-screen Club QR code', () => {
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

  // Launch order B3: Share club invite, through the browser's own share sheet (Safari on iPhone,
  // Chrome on Android alike), with the invite's own link, untouched.
  describe('sharing an invite', () => {
    const withShareSheet = (share: (data: ShareData) => Promise<void>) => {
      const spy = vi.fn(share);
      Object.defineProperty(navigator, 'share', { configurable: true, value: spy });
      return spy;
    };
    afterEach(() => {
      delete (navigator as { share?: unknown }).share;
    });

    it("opens the share sheet with the club's invite link and Overcastly's words", async () => {
      const share = withShareSheet(async () => undefined);
      await renderSignedIn(sampleData(), '#/roster');
      const dialog = await createInviteLink();
      const link = (await screen.findByTestId<HTMLInputElement>('invite-link')).value;
      fireEvent.click(await within(dialog).findByRole('button', { name: SHARE_INVITE.action }));
      const club = sampleData().club!.name;
      await waitFor(() =>
        expect(share).toHaveBeenCalledWith({
          title: SHARE_INVITE.title(club),
          text: SHARE_INVITE.text(club),
          url: link,
        }),
      );
      // The invite's own link: no tag added, the key still only in the fragment.
      expect(new URL(link).search).toBe('');
      expect(decodeJoinUrl(link).target).toMatchObject({ kind: 'club' });
      expect(SHARE_INVITE.text(club)).toContain(APP_NAME);
      expect(SHARE_INVITE.text(club)).not.toMatch(/911|emergency/i);
    });

    it('says nothing when the admin closes the sheet, and says so when it would not open', async () => {
      const abort = new DOMException('Share canceled', 'AbortError');
      const share = withShareSheet(async () => Promise.reject(abort));
      await renderSignedIn(sampleData(), '#/roster');
      const dialog = await createInviteLink();
      const button = await within(dialog).findByRole('button', { name: SHARE_INVITE.action });
      fireEvent.click(button);
      await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
      expect(within(dialog).queryByText(SHARE_FAILED)).toBeNull();
      share.mockImplementation(async () => Promise.reject(new TypeError('not allowed')));
      fireEvent.click(button);
      expect(await within(dialog).findByRole('button', { name: SHARE_FAILED })).toBeTruthy();
      // The link and its copy button are still there.
      expect(screen.getByTestId('invite-link')).toBeTruthy();
    });

    it('is not offered where the browser has no share sheet (the copy button does the job)', async () => {
      await renderSignedIn(sampleData(), '#/roster');
      const dialog = await createInviteLink();
      await screen.findByTestId('invite-link');
      expect(within(dialog).queryByRole('button', { name: SHARE_INVITE.action })).toBeNull();
      expect(within(dialog).getByRole('button', { name: 'Copy invite link' })).toBeTruthy();
    });
  });

  describe('active invites', () => {
    it('lists the invites someone could still join with, soonest to stop first', async () => {
      const data = sampleData();
      data.invites = [
        invite(1, 20, { uses: 3 }),
        invite(2, 5),
        invite(3, -1),
        invite(4, 9, { uses: 2, maxUses: 2 }),
        invite(5, 9, { role: 'guest', uses: 1, maxUses: 4 }),
      ];
      await renderSignedIn(data, '#/roster');
      const rows = await activeRows();
      expect(rows).toHaveLength(3);
      expect(rows[0]).toMatch(/^Member invite.*Works until .*Not used yet\./);
      expect(rows[1]).toMatch(/^Guest invite.*1 of 4 uses\./);
      expect(rows[2]).toMatch(/^Member invite.*Used 3 times\./);
    });

    it("shows an active invite's Club QR code again, full screen, making no new invite", async () => {
      const data = sampleData();
      data.invites = [invite(1, 5)];
      const client = fakeClubClient(data);
      const createInvite = vi.spyOn(client, 'createInvite');
      await renderSignedIn(data, '#/roster', client);
      await activeRows();
      fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${ACTIVE_INVITES.show}`) }));
      const sheet = await clubQrSheet();
      expect(within(sheet).getByRole('img', { name: CLUB_QR_SHEET.imageLabel })).toBeTruthy();
      expect(createInvite).not.toHaveBeenCalled();
    });

    it('says there are none, and lists a new invite as soon as it is made', async () => {
      await renderSignedIn(sampleData(), '#/roster');
      expect(await screen.findByText(ACTIVE_INVITES.none)).toBeTruthy();
      await createInviteLink();
      await screen.findByTestId('invite-link');
      expect(await activeRows()).toEqual([expect.stringMatching(/^Member invite.*Not used yet\./)]);
    });
  });

  describe('a club with no open plan (owner bug 2026-12-05: a second phone could not join)', () => {
    it.each([
      ['never had one', null],
      ['lapsed', 'canceled'],
    ] as const)(
      'says members join with a club plan and links to Billing, making no invite (%s)',
      async (_case, status) => {
        const data = sampleData();
        data.subscription = status
          ? { ...data.subscription!, status, paidThrough: iso(Date.now() - 60 * DAY_MS) }
          : null;
        await renderSignedIn(data, '#/roster');
        const dialog = await createInviteLink();
        expect(await within(dialog).findByText(INVITE_PLAN_NEEDED)).toBeTruthy();
        expect(
          within(dialog).getByRole('link', { name: 'Go to Billing' }).getAttribute('href'),
        ).toBe('#/billing');
        expect(within(dialog).queryByTestId('invite-link')).toBeNull();
        expect(data.invites).toHaveLength(0);
      },
    );
  });

  it('tells the admin that new members sign in once to finish joining', async () => {
    await renderSignedIn(sampleData(), '#/roster');
    const dialog = await createInviteLink();
    expect(dialog.textContent).toContain(MEMBER_SIGNS_IN);
    expect(NO_OTHER_MEMBERS.steps).toContain(MEMBER_SIGNS_IN);
  });

  it('tells the admin that someone taken off the roster needs an invite made since', async () => {
    await renderSignedIn(sampleData(), '#/roster');
    expect((await createInviteLink()).textContent).toContain(REMOVED_NEED_NEW_INVITE);
  });

  it("tells the admin building a map pack how members' phones get it, in the app's words", async () => {
    await renderSignedIn(sampleData(), '#/maps');
    const dialog = await openBuildDialog();
    expect(dialog.textContent).toContain(CLUB_MAP_PACK_ON_PHONES);
  });
});
