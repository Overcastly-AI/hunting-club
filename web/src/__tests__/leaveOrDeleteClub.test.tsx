// Leave club and Delete club (job A21) in Club settings' danger zone: who sees which, the confirm
// steps, the rules said before asking (the only admin; a plan that still bills) and the club
// service's own refusals, no signal said in place, and the page once the club is gone.
import {
  ADMIN_PAGES,
  CLUB_SETTINGS,
  ClubApiRequestError,
  clubEndRefusalWords,
  DELETE_CLUB,
  LEAVE_CLUB,
  NO_CONNECTION,
  RESET_CLUB_KEY,
} from '@huntclub/shared';
import { axeViolations } from '@huntclub/ui/testing/axe';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { WEB_PLACES } from '../components/DeleteAccountDialog';
import { renderSignedIn } from '../testing/app';
import { SETTINGS } from '../testing/clubSettings';
import { asMember, fakeClubClient, sampleData } from '../testing/fakeClubApi';
import type { MemoryClubData } from '@huntclub/shared/testing';

const CLUB = sampleData().club!.name;
const danger = () => screen.getByRole('region', { name: CLUB_SETTINGS.dangerZone });

/** Opens one of the danger zone's steps: its dialog. */
async function open(action: string, title: string) {
  fireEvent.click(within(danger()).getByRole('button', { name: action }));
  return within(await screen.findByRole('alertdialog', { name: title }));
}

/** The sample club with no plan on: nothing keeps it from being deleted. */
function noPlan(data: MemoryClubData = sampleData()) {
  data.subscription = { ...data.subscription!, status: 'canceled' };
  return data;
}

/** Back on My club with no club left: its Create club form. */
const backHomeWithNoClub = () =>
  waitFor(() => expect(screen.getByRole('button', { name: 'Create club' })).toBeTruthy());

beforeEach(() => localStorage.clear());

describe('the danger zone', () => {
  it('gives an admin Reset club key, Leave club and Delete club, each saying what it does', async () => {
    await renderSignedIn(sampleData(), SETTINGS);
    const buttons = within(danger()).getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual([
      RESET_CLUB_KEY.action,
      LEAVE_CLUB.action,
      DELETE_CLUB.action,
    ]);
    for (const hint of [LEAVE_CLUB.hint, DELETE_CLUB.hint])
      expect(within(danger()).getByText(hint)).toBeTruthy();
    // The kit's buttons: a 48 px hit area, at least 48 tall on touch.
    for (const b of buttons) {
      expect(b.classList).toContain('hit');
      expect(b.classList).toContain('touch:min-h-hit');
    }
  });

  it('gives a member Leave club alone', async () => {
    const data = asMember(sampleData());
    data.members[1] = { ...data.members[1]!, role: 'admin' };
    await renderSignedIn(data, SETTINGS);
    const buttons = within(danger()).getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual([LEAVE_CLUB.action]);
  });
});

/** Dale is a member; Ruth runs the club. */
const memberData = () => {
  const data = asMember(sampleData());
  data.members[1] = { ...data.members[1]!, role: 'admin' };
  return data;
};

describe('Leave club', () => {
  it('says what happens, then takes the member off the roster and goes to My club', async () => {
    const data = memberData();
    const { container } = await renderSignedIn(data, SETTINGS);
    const dialog = await open(LEAVE_CLUB.action, LEAVE_CLUB.title(CLUB));
    for (const effect of LEAVE_CLUB.effects) expect(dialog.getByText(effect)).toBeTruthy();
    expect(await axeViolations(container.ownerDocument.body)).toEqual([]);
    fireEvent.click(dialog.getByRole('button', { name: LEAVE_CLUB.action }));
    expect(await screen.findByText(LEAVE_CLUB.done(CLUB))).toBeTruthy();
    await backHomeWithNoClub();
    expect(data.members.map((m) => m.displayName)).not.toContain('Dale Morgan');
  });

  it('holds the only admin with others on the roster, and sends them to Members', async () => {
    const data = sampleData();
    const { container } = await renderSignedIn(data, SETTINGS);
    const words = clubEndRefusalWords('soleAdmin', WEB_PLACES);
    const dialog = await open(LEAVE_CLUB.action, words.title);
    expect(dialog.getByText(words.line)).toBeTruthy();
    expect(dialog.getByRole('link', { name: ADMIN_PAGES.roster }).getAttribute('href')).toBe(
      '#/roster',
    );
    expect(dialog.queryByRole('button', { name: LEAVE_CLUB.action })).toBeNull();
    expect(await axeViolations(container.ownerDocument.body)).toEqual([]);
    expect(data.members).toHaveLength(3);
  });

  it('tells the only one in the club to delete it instead', async () => {
    const data = sampleData();
    data.members = data.members.slice(0, 1);
    await renderSignedIn(data, SETTINGS);
    const words = clubEndRefusalWords('alone', WEB_PLACES);
    expect((await open(LEAVE_CLUB.action, words.title)).getByText(words.line)).toBeTruthy();
  });
});

describe('Leave club, refused or offline', () => {
  it("shows the club service's own refusal when the roster here was out of date", async () => {
    const data = memberData();
    const client = fakeClubClient(data);
    vi.spyOn(client, 'removeMember').mockRejectedValue(
      new ClubApiRequestError('sole_admin', 409, 'sole_admin', [
        { id: data.club!.id, name: CLUB, livePlan: true },
      ]),
    );
    await renderSignedIn(data, SETTINGS, client);
    const dialog = await open(LEAVE_CLUB.action, LEAVE_CLUB.title(CLUB));
    fireEvent.click(dialog.getByRole('button', { name: LEAVE_CLUB.action }));
    const words = clubEndRefusalWords('soleAdmin', WEB_PLACES);
    expect(await screen.findByRole('alertdialog', { name: words.title })).toBeTruthy();
  });

  it('with no signal, says so and stays open; nothing changes', async () => {
    const data = memberData();
    const client = fakeClubClient(data);
    vi.spyOn(client, 'removeMember').mockRejectedValue(new ClubApiRequestError('network', 0));
    await renderSignedIn(data, SETTINGS, client);
    const dialog = await open(LEAVE_CLUB.action, LEAVE_CLUB.title(CLUB));
    fireEvent.click(dialog.getByRole('button', { name: LEAVE_CLUB.action }));
    expect((await dialog.findByRole('alert')).textContent).toBe(NO_CONNECTION);
    expect(dialog.getByRole('button', { name: LEAVE_CLUB.action })).toBeTruthy();
    expect(data.members).toHaveLength(3);
  });
});

describe('Delete club', () => {
  it('while the plan still bills, sends the admin to Billing first', async () => {
    const data = sampleData();
    const { container } = await renderSignedIn(data, SETTINGS);
    const words = clubEndRefusalWords('planOn', WEB_PLACES);
    const dialog = await open(DELETE_CLUB.action, words.title);
    expect(dialog.getByText(words.line)).toBeTruthy();
    expect(dialog.getByRole('link', { name: ADMIN_PAGES.billing }).getAttribute('href')).toBe(
      '#/billing',
    );
    expect(await axeViolations(container.ownerDocument.body)).toEqual([]);
    expect(data.club).not.toBeNull();
  });

  it('waits for the club name typed, then deletes the club and goes to My club', async () => {
    const data = noPlan();
    const { container } = await renderSignedIn(data, SETTINGS);
    const dialog = await open(DELETE_CLUB.action, DELETE_CLUB.title(CLUB));
    for (const effect of DELETE_CLUB.effects) expect(dialog.getByText(effect)).toBeTruthy();
    const button = dialog.getByRole('button', { name: DELETE_CLUB.action });
    const name = dialog.getByLabelText(DELETE_CLUB.typeLabel(CLUB));
    expect(button).toHaveProperty('disabled', true);
    fireEvent.change(name, { target: { value: CLUB.slice(0, 4) } });
    expect(button).toHaveProperty('disabled', true);
    expect(await axeViolations(container.ownerDocument.body)).toEqual([]);
    fireEvent.change(name, { target: { value: ` ${CLUB.toLowerCase()} ` } });
    expect(button).toHaveProperty('disabled', false);
    fireEvent.click(button);
    expect(await screen.findByText(DELETE_CLUB.done(CLUB))).toBeTruthy();
    await backHomeWithNoClub();
    expect(data.club).toBeNull();
  });
});

describe('Delete club, refused', () => {
  it("shows the club service's plan_active refusal, and no signal in place", async () => {
    const data = noPlan();
    const client = fakeClubClient(data);
    const deleteClub = vi
      .spyOn(client, 'deleteClub')
      .mockRejectedValueOnce(new ClubApiRequestError('network', 0))
      .mockRejectedValueOnce(new ClubApiRequestError('plan_active', 409));
    await renderSignedIn(data, SETTINGS, client);
    const dialog = await open(DELETE_CLUB.action, DELETE_CLUB.title(CLUB));
    fireEvent.change(dialog.getByLabelText(DELETE_CLUB.typeLabel(CLUB)), {
      target: { value: CLUB },
    });
    fireEvent.click(dialog.getByRole('button', { name: DELETE_CLUB.action }));
    expect((await dialog.findByRole('alert')).textContent).toBe(NO_CONNECTION);
    fireEvent.click(dialog.getByRole('button', { name: DELETE_CLUB.action }));
    const words = clubEndRefusalWords('planOn', WEB_PLACES);
    expect(await screen.findByRole('alertdialog', { name: words.title })).toBeTruthy();
    expect(deleteClub).toHaveBeenCalledTimes(2);
    expect(data.club).not.toBeNull();
  });
});
