// Leaving with changes not saved yet (web admin audit 2026-12-14): a map editor with a change or
// a settings form with edits asks before another page, another club, or closing the tab, and
// stays as it was when the admin keeps it. Nothing is asked when nothing changed.
import { ADMIN_PAGES, CLUB_SETTINGS } from '@huntclub/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { LEAVE_UNSAVED } from '../components/unsavedChanges';
import { CLUB_LABEL } from '../shell/ClubSwitcher';
import { go, renderSignedIn } from '../testing/app';
import { OTHER_CLUBS, otherClub, sampleData } from '../testing/fakeClubApi';
import { addToMap, stubPointerEvents } from '../testing/mapPointer';
import { pressMenuTrigger } from '../testing/shell';

stubPointerEvents();

/** The admin's answer to "Leave without saving?", watched. */
const answer = (leave: boolean) => vi.spyOn(window, 'confirm').mockReturnValue(leave);

afterEach(() => vi.restoreAllMocks());

/** Whether closing the tab now would ask (the browser's own "Leave site?"). */
function closingAsks() {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

const standName = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Stand name' });

describe('a map editor with a change', () => {
  async function namingStand() {
    await renderSignedIn(sampleData(), '#/club');
    await addToMap('stand');
    fireEvent.change(standName(), { target: { value: 'Fence Row' } });
  }

  it('keeps the editor and the address when the admin stays', async () => {
    await namingStand();
    const confirm = answer(false);
    go('#/roster');
    expect(confirm).toHaveBeenCalledWith(LEAVE_UNSAVED);
    expect(window.location.hash).toBe('#/club');
    expect(screen.queryByRole('heading', { level: 1, name: ADMIN_PAGES.roster })).toBeNull();
    expect(standName().value).toBe('Fence Row');
    expect(closingAsks()).toBe(true);
  });

  it('goes when the admin says to leave', async () => {
    await namingStand();
    answer(true);
    go('#/roster');
    expect(await screen.findByRole('heading', { level: 1, name: ADMIN_PAGES.roster })).toBeTruthy();
    await waitFor(() => expect(closingAsks()).toBe(false));
  });

  it('asks nothing for an editor opened but not changed', async () => {
    await renderSignedIn(sampleData(), '#/club');
    await addToMap('stand');
    const confirm = answer(false);
    expect(closingAsks()).toBe(false);
    go('#/roster');
    expect(await screen.findByRole('heading', { level: 1, name: ADMIN_PAGES.roster })).toBeTruthy();
    expect(confirm).not.toHaveBeenCalled();
  });
});

/** The account's other club, in the switcher. */
const OTHER = OTHER_CLUBS[0].name;

/** Club settings with the club name edited, in an account with a second club. */
async function editing() {
  const data = sampleData();
  data.otherClubs = [otherClub(0, 'admin', true)];
  await renderSignedIn(data, '#/settings');
  fireEvent.change(screen.getByLabelText(CLUB_SETTINGS.details.name), {
    target: { value: 'Cedar Hollow' },
  });
}

/** Chooses `name` in the club switcher. */
async function chooseClub(name: string) {
  pressMenuTrigger(await screen.findByRole('button', { name: new RegExp(`^${CLUB_LABEL}: `) }));
  const menu = await screen.findByRole('menu');
  fireEvent.click(within(menu).getByRole('menuitem', { name: new RegExp(`^${name}`) }));
}

describe('Club settings with edits', () => {
  it('asks before another club, and keeps the club and the edit when the admin stays', async () => {
    await editing();
    const confirm = answer(false);
    await chooseClub(OTHER);
    expect(confirm).toHaveBeenCalledWith(LEAVE_UNSAVED);
    const trigger = screen.getByRole('button', { name: new RegExp(`^${CLUB_LABEL}: `) });
    expect(trigger.textContent).toContain(sampleData().club!.name);
    expect(screen.getByLabelText<HTMLInputElement>(CLUB_SETTINGS.details.name).value).toBe(
      'Cedar Hollow',
    );
  });

  it('switches when the admin says to leave', async () => {
    await editing();
    answer(true);
    await chooseClub(OTHER);
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: new RegExp(`^${CLUB_LABEL}: `) }).textContent,
      ).toContain(OTHER),
    );
  });

  it('asks nothing once the edit is saved', async () => {
    await editing();
    fireEvent.click(screen.getByRole('button', { name: CLUB_SETTINGS.details.save }));
    expect(await screen.findByText(CLUB_SETTINGS.details.saved)).toBeTruthy();
    const confirm = answer(false);
    go('#/roster');
    expect(await screen.findByRole('heading', { level: 1, name: ADMIN_PAGES.roster })).toBeTruthy();
    expect(confirm).not.toHaveBeenCalled();
  });
});
