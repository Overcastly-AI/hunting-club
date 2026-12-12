// Constants only, so app.config.ts (plain Node, no bundler) can read it: the iOS query scheme and
// the Android <queries> intent that let Send feedback ask whether the phone has a mail app.

/** The URL scheme Send feedback opens: the phone's mail app (iOS and Android alike). */
export const MAIL_SCHEME = 'mailto';
