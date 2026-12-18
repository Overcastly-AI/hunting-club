// The invite Dialog's words (ClubInvite, InviteDialog), also used by Members and the tests.

/** The Members page's header button and the dialog it opens: the club's one invite path. */
export const INVITE_TITLE = 'Invite members';

/** The dialog's button that makes the invite. */
export const CREATE_INVITE = 'Create invite link';

/**
 * Said instead of an invite while the club has no open plan: members can only join a club with
 * one (the club service refuses the invite, and would refuse every phone that scanned it).
 */
export const INVITE_PLAN_NEEDED =
  'Members can join once the club plan is on. Start or renew it in Billing, then make the invite.';

/**
 * Said with every invite: someone an admin removed from the club is refused by invites made before
 * that (the club API's member_removed), so they need this new one, or to be added back.
 */
export const REMOVED_NEED_NEW_INVITE =
  'Someone you removed from the club can only rejoin with an invite made since then.';

/** How a new member finishes joining, said wherever the admin makes or waits on an invite. */
export const MEMBER_SIGNS_IN =
  'They sign in once in the app with their email, then show up in Members.';

/** Opens the Club QR code over the whole window, to scan from a phone or print. */
export const SHOW_FULL_SCREEN = 'Show full screen';

/** The copy button's word: what it copies. */
export const COPY_INVITE = 'Copy invite link';
