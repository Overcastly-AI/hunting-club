// Words on the phone app's screens that other surfaces (the web admin, the Club QR sheet) point
// people to. The app's own screens read them from here too, so the web never names a tab, row
// or page the app does not have (UX audit 2026-12-05, M10).

/** Labels the app shows, by where they appear. */
export const APP_LABELS = {
  /** The bottom tab with the party, the club and the scan entry. */
  clubTab: 'Club',
  /** The Club tab's row (and onboarding's button) that opens the camera for a Party or Club QR code. */
  scanQrCode: 'Scan a QR code',
  /** What the club's map pack is called where the phone lists what it has saved. */
  clubMap: 'Club map',
  /** The map's layer picker: its button's name and its sheet's title. */
  layers: 'Map layers',
  /** The Layers page that lists the maps kept on the phone. */
  savedOnThisPhone: 'Saved on this phone',
  /** The map control that frames the club's property (the app and the web admin alike). */
  fitProperty: 'Fit property',
  /** The map control that centres the map on you (the app's maps and the web admin's alike). */
  findMe: 'Find me',
  /** The Club tab's group of rows for the signed-in club account (Sign in or out, Delete account). */
  clubAccount: 'Club account',
  /** Its row (and the web admin's account menu item) that deletes the club account. */
  deleteAccount: 'Delete account',
  /** The Club tab's last group: Privacy, Terms, Send feedback, crash reports and the error log. */
  about: 'About',
  /** The About group's switch for crash reports (named in the Privacy Policy). */
  sendCrashReports: 'Send crash reports',
  /** The About group's row that writes to us from the phone's mail app (no account, no network). */
  sendFeedback: 'Send feedback',
} as const;

/** What a screen says when something fails for a reason it cannot name (app and web alike). */
export const SOMETHING_WENT_WRONG = 'Something went wrong. Try again.';

/** Where a member scans the Club QR code in the app: "Club tab → Scan a QR code". */
export const CLUB_QR_SCAN_PATH = `${APP_LABELS.clubTab} tab → ${APP_LABELS.scanQrCode}`;

/** Where crash reports are turned off in the app: "Club tab → About → Send crash reports". */
export const CRASH_REPORTS_SETTING_PATH = `${APP_LABELS.clubTab} tab → ${APP_LABELS.about} → ${APP_LABELS.sendCrashReports}`;

/** Where a signed-in member deletes their account in the app: "Club tab → Club account → Delete account". */
export const DELETE_ACCOUNT_APP_PATH = `${APP_LABELS.clubTab} tab → ${APP_LABELS.clubAccount} → ${APP_LABELS.deleteAccount}`;

/** How a member's phone gets the club's map pack (said wherever an admin builds one). */
export const CLUB_MAP_PACK_ON_PHONES = `Members' phones download it the next time they open the app with signal. It shows as ${APP_LABELS.clubMap} under ${APP_LABELS.layers} → ${APP_LABELS.savedOnThisPhone}.`;

/** The safety feature's name (never styled or worded like an emergency call), on every surface. */
export const ASK_FOR_A_HAND = 'Ask for a Hand';

/** Said where no radio is paired: the app's radio status and the web roster's radio column. */
export const NO_RADIO_PAIRED = 'No radio paired';

/** The not-found page's title on the web admin and the public site. */
export const PAGE_NOT_FOUND = 'Page not found';

/** The Back button's spoken name on the layer picker's inner pages (app and web alike). */
export const BACK_TO_LAYERS = `Back to ${APP_LABELS.layers.toLowerCase()}`;

/** The layer picker's button that puts the catalog's defaults back (app and web alike). */
export const RESET_LAYERS = 'Reset to default';
