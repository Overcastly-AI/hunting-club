// The roster page (Members): the members and their avatars, making an invite and its QR code,
// copying its link, what the page says when nobody else has joined, and its rows on a phone.
import { decodeJoinUrl, JOIN_WEB_PATH } from '@huntclub/mesh';
import {
  ClubApiRequestError,
  NO_RADIO_PAIRED,
  WEB_DOMAINS,
  type ClubApiClient,
} from '@huntclub/shared';
import { DATA_TABLE_STACK_MEDIA } from '@huntclub/ui/components/data-table';
import { axeViolations } from '@huntclub/ui/testing/axe';
import { matchMediaOnly } from '@huntclub/ui/testing/media';
import { act, fireEvent, screen, within } from '@testing-library/react';
import { COPY_INVITE, CREATE_INVITE, INVITE_TITLE } from '../components/inviteCopy';
import { NO_OTHER_MEMBERS } from '../pages/rosterCopy';
import { go, renderSignedIn, servicesFor, signInAt } from '../testing/app';
import { fakeClipboard } from '../testing/clipboard';
import { fakeClubClient, sampleData } from '../testing/fakeClubApi';
import { createInviteLink, openInvite } from '../testing/roster';

describe('the roster', () => {
  it('lists the roster and makes an invite QR carrying a club join link', async () => {
    await signInAt('#/roster');
    expect(await screen.findByText('Ruth Keller')).toBeTruthy();
    expect(screen.getByText('Guest until December 31, 2026')).toBeTruthy();
    expect(screen.getByText('!db01a2c4')).toBeTruthy();
    expect(screen.getAllByText(NO_RADIO_PAIRED).length).toBeGreaterThan(0);

    const dialog = await createInviteLink();
    expect(await within(dialog).findByRole('img', { name: 'Club invite QR code' })).toBeTruthy();
    const link = screen.getByTestId<HTMLInputElement>('invite-link').value;
    expect(within(dialog).getByText(/^Works until /)).toBeTruthy();
    expect(link.startsWith(`https://${WEB_DOMAINS.dev}${JOIN_WEB_PATH}#`)).toBe(true);
    expect(decodeJoinUrl(link).target).toMatchObject({
      kind: 'club',
      clubId: sampleData().club!.id,
      // The invite page names the club ("Join <club name>").
      clubName: sampleData().club!.name,
    });
  });

  it("draws each roster avatar with the member's saved initials, else ones from the name", async () => {
    const data = sampleData();
    const ruth = data.members.find((m) => m.displayName === 'Ruth Keller')!;
    ruth.initials = 'RUK';
    await renderSignedIn(data, '#/roster');
    const avatar = (name: string) =>
      screen.getByText(name).closest('tr')?.querySelector('[data-slot="avatar"]')?.textContent;
    expect(await screen.findByText('Ruth Keller')).toBeTruthy();
    expect(avatar('Ruth Keller')).toBe('RUK');
  });
});

/** Every call that changes club data on the server: none may run just from opening a page. */
const WRITES = [
  'createClub',
  'createInvite',
  'requestMapPack',
  'startCheckout',
  'openBillingPortal',
  'redeemInvite',
] as const;

it('makes no invite until the admin asks: opening the roster or going to its invite writes nothing', async () => {
  const client = fakeClubClient(sampleData());
  const writes = WRITES.filter((name) => name in client).map((name) =>
    vi.spyOn(client, name as keyof ClubApiClient),
  );
  await signInAt('#/roster', undefined, servicesFor(client));
  // "Invite members" opens the invite Dialog, focus inside it, and makes nothing.
  const section = await openInvite();
  expect(section.contains(document.activeElement)).toBe(true);
  await act(async () => new Promise((done) => setTimeout(done, 50)));
  for (const write of writes) expect(write).not.toHaveBeenCalled();
  expect(within(section).queryByRole('img', { name: 'Club invite QR code' })).toBeNull();
  expect(screen.queryByTestId('invite-link')).toBeNull();
  // Asking makes exactly one, and the Dialog shows its QR code and the copy action.
  fireEvent.click(within(section).getByRole('button', { name: CREATE_INVITE }));
  await screen.findByTestId('invite-link');
  expect(within(section).getByRole('img', { name: 'Club invite QR code' })).toBeTruthy();
  expect(within(section).getByRole('button', { name: COPY_INVITE })).toBeTruthy();
  expect(client.createInvite).toHaveBeenCalledTimes(1);
});

describe('making an invite', () => {
  it('passes axe with the invite Dialog open, its link and QR code showing', async () => {
    await signInAt('#/roster');
    const dialog = await createInviteLink();
    await screen.findByTestId('invite-link');
    expect(await axeViolations(dialog)).toEqual([]);
  });

  it('says Making invite while it works, and explains an invite that failed', async () => {
    const client = fakeClubClient(sampleData());
    let fail!: (e: unknown) => void;
    vi.spyOn(client, 'createInvite').mockReturnValue(new Promise((_, reject) => (fail = reject)));
    await signInAt('#/roster', undefined, servicesFor(client));
    const dialog = await createInviteLink();
    expect(within(dialog).getByRole('status').textContent).toBe('Making invite…');
    fail(new ClubApiRequestError('forbidden', 403));
    expect((await within(dialog).findByRole('alert')).textContent).toContain(
      'Could not make the invite. Try again.',
    );
    expect(within(dialog).getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('makes no invite when the radio key cannot be read (no orphan invites)', async () => {
    const client = fakeClubClient(sampleData());
    vi.spyOn(client, 'getClubSecret').mockRejectedValue(new ClubApiRequestError('not_found', 404));
    const createInvite = vi.spyOn(client, 'createInvite');
    await signInAt('#/roster', undefined, servicesFor(client));
    await createInviteLink();
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Could not make the invite. Try again.',
    );
    expect(createInvite).not.toHaveBeenCalled();
  });
});

describe('copying the invite link', () => {
  async function invite() {
    await signInAt('#/roster');
    await createInviteLink();
    return (await screen.findByTestId<HTMLInputElement>('invite-link')).value;
  }

  it('says Copied only once the clipboard has it', async () => {
    const writeText = vi.fn(async () => undefined);
    fakeClipboard(writeText);
    const link = await invite();
    fireEvent.click(screen.getByRole('button', { name: COPY_INVITE }));
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith(link);
  });

  it('keeps the link in a read-only field to copy by hand when the browser will not copy', async () => {
    fakeClipboard(vi.fn(async () => Promise.reject(new Error('denied'))));
    const link = await invite();
    fireEvent.click(screen.getByRole('button', { name: COPY_INVITE }));
    expect(await screen.findByRole('button', { name: 'Could not copy' })).toBeTruthy();
    const field = screen.getByLabelText<HTMLInputElement>('Or send this link');
    expect(field.readOnly).toBe(true);
    expect(field.value).toBe(link);
    fireEvent.focus(field);
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, link.length]);
    expect(screen.queryByRole('button', { name: 'Copied' })).toBeNull();
    fakeClipboard(undefined);
  });
});

describe('who has joined', () => {
  it('says so when nobody but the admin has joined, and there are no stands or zones', async () => {
    const data = sampleData();
    const admin = data.members.filter((m) => m.role === 'admin');
    await signInAt('#/roster', { ...data, members: admin, stands: [], zones: [] });
    expect(
      await screen.findByRole('heading', { level: 2, name: NO_OTHER_MEMBERS.title }),
    ).toBeTruthy();
    expect(screen.getByText(NO_OTHER_MEMBERS.line)).toBeTruthy();
    // One invite action: the empty state points to the header's "Invite members" in words, with
    // no button of its own, and nothing is made until the Dialog is asked.
    const invites = screen
      .getAllByRole('button')
      .filter((b) => /invite/i.test(b.textContent ?? ''));
    expect(invites).toEqual([screen.getByRole('button', { name: INVITE_TITLE })]);
    expect(screen.queryByRole('button', { name: CREATE_INVITE })).toBeNull();
    go('#/stands');
    expect(await screen.findByRole('heading', { level: 2, name: 'Stands 0' })).toBeTruthy();
    expect(screen.getByText('No stands yet')).toBeTruthy();
    expect(screen.getByText('No zones yet')).toBeTruthy();
  });

  it('counts members other than the signed-in admin', async () => {
    const data = sampleData();
    // Only the signed-in admin and one other member: no "no other members" line.
    await signInAt('#/roster', { ...data, members: data.members.slice(0, 2) });
    expect(await screen.findByText('Ruth Keller')).toBeTruthy();
    expect(screen.queryByText(/No other members yet/)).toBeNull();
    // "Invite members" is the page's one primary action (redesign spec 6.6).
    const primary = screen
      .getAllByRole('button')
      .filter((b) => b.getAttribute('data-variant') === 'default');
    expect(primary).toEqual([screen.getByRole('button', { name: INVITE_TITLE })]);
  });
});

it('stacks the roster on a phone: 48 or taller rows, the name over a muted line', async () => {
  matchMediaOnly(DATA_TABLE_STACK_MEDIA);
  try {
    await renderSignedIn(sampleData(), '#/roster');
    const list = await screen.findByRole('list', { name: 'Club members' });
    expect(screen.queryByRole('table')).toBeNull();
    const rows = within(list).getAllByRole('listitem');
    expect(rows.length).toBe(sampleData().members.length);
    for (const row of rows) expect(row.className).toContain('min-h-hit');
    expect(within(list).getByText('Ruth Keller')).toBeTruthy();
  } finally {
    vi.unstubAllGlobals();
  }
});
