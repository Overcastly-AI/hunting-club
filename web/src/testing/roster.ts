// Driving the Roster's invite Dialog in tests.
import { fireEvent, screen, within } from '@testing-library/react';
import { CREATE_INVITE, INVITE_TITLE } from '../components/inviteCopy';
import { sampleData } from './fakeClubApi';

/** Opens the roster's invite Dialog from the header (which makes nothing until asked). */
export async function openInvite() {
  fireEvent.click(await screen.findByRole('button', { name: INVITE_TITLE }));
  return screen.findByRole('dialog', { name: INVITE_TITLE });
}

/** Asks the invite Dialog for the link; resolves to the Dialog. */
export async function createInviteLink() {
  const dialog = await openInvite();
  fireEvent.click(within(dialog).getByRole('button', { name: CREATE_INVITE }));
  return dialog;
}

/** The full-screen Club QR sheet, once it shows. */
export const clubQrSheet = () => screen.findByRole('dialog', { name: sampleData().club!.name });

/** The sample club's admin (signed in), and a member. */
export const RUTH = 'Ruth Keller';
export const DALE = 'Dale Morgan';
