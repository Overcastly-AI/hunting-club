import { CLUB_QR_SCAN_PATH, errorText } from '@huntclub/shared';
import { INVITE_TITLE, MEMBER_SIGNS_IN } from '../components/ClubInvite';

/** The roster's word for a member with no radio paired yet. */
export const NO_RADIO = 'No radio paired';

/** Said instead of Invite members to anyone who is not a club admin (the club API refuses them). */
export const ONLY_ADMINS_INVITE = 'Only club admins can invite members.';

/** The admin's list of invites someone could still join with. */
export const ACTIVE_INVITES = {
  title: 'Active invites',
  none: `None right now. ${INVITE_TITLE} makes one.`,
  show: 'Show QR code',
  loading: 'Loading invites',
  loadFailed: errorText("Couldn't load the invites."),
  /** Revoke an unused invite (A11): its QR code and link stop letting anyone join. */
  revoke: 'Revoke',
  revokeTitle: "Revoke this invite? Anyone holding the QR code can't join with it.",
  keep: 'Keep invite',
  revoking: 'Revoking…',
  revoked: 'Invite revoked',
} as const;

/**
 * Said under the table while the admin is the only member. It points to the header's Invite
 * members in words, with no button of its own: there is one invite action.
 */
export const NO_OTHER_MEMBERS = {
  title: 'No other members yet',
  line: `Use ${INVITE_TITLE} above to make the Club QR code. Members scan it in the app (${CLUB_QR_SCAN_PATH}) or with their phone camera.`,
  steps: ['Their app joins the club: its map, stands and zones.', MEMBER_SIGNS_IN],
} as const;
