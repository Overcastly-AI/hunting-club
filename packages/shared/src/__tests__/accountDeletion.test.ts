// Delete account's words (web admin and app alike): the type-to-confirm rule and the refusal's
// line for each club that still needs its admin.
import {
  ACCOUNT_DELETION,
  clubHoldsAdmin,
  DELETE_ACCOUNT_WORD,
  deleteAccountConfirmed,
  soleAdminLine,
} from '../accountDeletion';
import { ADMIN_PAGES, APP_NAME, SUPPORT_EMAIL } from '../app';

const CLUB = { id: '00000000-0000-4000-8000-000000000001', name: 'Oak Ridge' };
const WEB = { billing: ADMIN_PAGES.billing, members: ADMIN_PAGES.roster };

it('confirms only on the word itself, in any case, spaces around it ignored', () => {
  expect(DELETE_ACCOUNT_WORD).toBe('DELETE');
  for (const typed of ['DELETE', 'delete', '  Delete '])
    expect(deleteAccountConfirmed(typed)).toBe(true);
  for (const typed of ['', 'DEL', 'DELETE ME', 'yes'])
    expect(deleteAccountConfirmed(typed)).toBe(false);
  expect(ACCOUNT_DELETION.typeLabel).toBe('Type DELETE to confirm');
});

it('sends a club with a live plan to Billing or the roster, and one with members to the roster', () => {
  expect(soleAdminLine({ ...CLUB, livePlan: true }, WEB)).toBe(
    'Oak Ridge: its plan is still on. Cancel it on Billing, or make another member an admin on Roster.',
  );
  expect(soleAdminLine({ ...CLUB, livePlan: false }, WEB)).toBe(
    'Oak Ridge: other members still hunt there. Make one of them an admin on Roster.',
  );
});

it('holds the admin only when nobody else runs a club that still bills or still has members', () => {
  const none = { otherAdmins: 0, livePlan: false, othersStay: false };
  expect(clubHoldsAdmin(none)).toBe(false);
  expect(clubHoldsAdmin({ ...none, livePlan: true })).toBe(true);
  expect(clubHoldsAdmin({ ...none, othersStay: true })).toBe(true);
  expect(clubHoldsAdmin({ otherAdmins: 1, livePlan: true, othersStay: true })).toBe(false);
});

it('names the app, says the radio keeps working, offers email, and never sounds like an emergency', () => {
  const all = [...Object.values(ACCOUNT_DELETION).flat()].join(' ');
  expect(all).toContain(APP_NAME);
  expect(all).toContain(SUPPORT_EMAIL);
  expect(all).toMatch(/Ask for a Hand keep working/);
  expect(all).not.toMatch(/911|emergency|urgent|warning|danger|!/i);
});
