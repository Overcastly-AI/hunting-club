// Loaded by app.config.ts in plain Node (no bundler): import only modules Node can run, with
// explicit extensions on relative imports, and never the @huntclub/shared package root.
import { APP_NAME } from '@huntclub/shared/app';

/**
 * Why the app wants each permission, in one place. The same words are the iOS system prompt
 * (Info.plist usage strings, set in app.config.ts) and the in-app explanation shown before it on
 * both platforms (src/permissions/*.ts). Notifications have no iOS usage string, so their words
 * live only in notifications.ts.
 */
export const PERMISSION_REASONS = {
  /**
   * NSLocationWhenInUseUsageDescription, and the in-app explanation before it on iOS and Android.
   * Location privacy (docs/SPEC.md rule 7): shared only while checked in or while the hunter's Ask
   * for a Hand is open (which always shares the exact location); under the club's Zone only
   * policy a check-in shares only the property and zone, unless the hunter shows their exact
   * location.
   */
  location: `${APP_NAME} uses your phone’s location to put you on the map and center the map on you. Your party or club sees where you are only while you are checked in or while your Ask for a Hand is open. Your club admin chooses whether checked-in members share an exact spot or only their zone. If your club shares zones only, a check-in shows just the property and zone you are in, unless you show your exact location.`,
  /** NSBluetoothAlwaysUsageDescription. */
  bluetooth: `${APP_NAME} uses Bluetooth to find your radio and talk to it, so you can text and share your location with your party with no cell service. It does not use Bluetooth to find your location.`,
  /** NSCameraUsageDescription. */
  camera: `${APP_NAME} uses the camera only to scan the QR code on another hunter’s phone or your club’s invite. No photos are taken or saved.`,
} as const;

/**
 * iOS Info.plist NSLocationTemporaryUsageDescriptionDictionary key for the one-time precise
 * location prompt (pinning a check-in spot); its words are PERMISSION_FIXES.precise.purpose.
 */
export const PRECISE_LOCATION_PURPOSE_KEY = 'PinYourSpot';

/**
 * What a permission or phone setting that is off stops, and how to put it right: the warnings the
 * app shows after the first ask (the map's status card, the radio blocks, onboarding). Plain words
 * about the field, never the system's own names for things beyond what a hunter sees in Settings.
 */
export const PERMISSION_FIXES = {
  bluetooth: {
    /** Refused (or taken back) in Settings: only Settings can change it. */
    deniedTitle: `Bluetooth is off for ${APP_NAME}`,
    /** How to put it right, in each phone's own Settings words. */
    deniedBody: {
      ios: `To use your radio, turn on Bluetooth for ${APP_NAME} in your iPhone’s Settings.`,
      android: `To use your radio, allow Nearby devices (on older phones, Location) for ${APP_NAME} in your phone’s Settings.`,
    },
    /**
     * Not allowed, and the phone may still ask: iOS not asked yet (a restored backup), or Android
     * not asked, reset for an unused app, or refused once. The app explains, then asks.
     */
    neededTitle: 'Allow Bluetooth for your radio',
    needed: `${APP_NAME} needs Bluetooth to reach your radio. Texts and alerts wait until you allow it.`,
    allow: 'Allow Bluetooth',
  },
  /** Notifications off, not asked, or iOS "Deliver Quietly": an alert can't wake a locked phone. */
  alerts: {
    title: 'Alerts won’t reach a locked phone',
    denied: `Notifications are off for ${APP_NAME}, so an Ask for a Hand or an overdue alert won’t show with the screen off. Allow them in Settings.`,
    ask: `${APP_NAME} can’t show notifications yet, so an Ask for a Hand or an overdue alert won’t show with the screen off.`,
    quiet: `${APP_NAME} alerts arrive quietly, with no sound and nothing on the Lock Screen, so an Ask for a Hand or an overdue alert can be missed.`,
    allow: 'Allow alerts',
  },
  /**
   * Pinning a check-in spot needs precise location: an approximate one can be a mile or more off,
   * and the party has to find the hunter there.
   */
  precise: {
    /** iOS's own one-time prompt (Info.plist, PRECISE_LOCATION_PURPOSE_KEY). */
    purpose: `${APP_NAME} needs your exact location to pin your spot, so your party can find you there.`,
    askTitle: 'Pin your exact spot?',
    deniedTitle: 'Precise location is off',
    ios: {
      askBody: `Precise Location is off for ${APP_NAME}, so your iPhone only knows roughly where you are, which can be a mile or more off. To pin your spot, allow your exact location when iOS asks.`,
      deniedBody: `To pin your spot, turn on Precise Location for ${APP_NAME} in your iPhone’s Settings (Location).`,
    },
    android: {
      askBody: `${APP_NAME} only has your approximate location, which can be a mile or more off. To pin your spot, choose Precise when your phone asks: Approximate won’t do.`,
      deniedBody: `To pin your spot, turn on Use precise location for ${APP_NAME} in your phone’s Settings (Permissions, Location).`,
    },
  },
  /**
   * The phone's Location switch off (Android). Android 11 and older only find Bluetooth radios with
   * it on (title, body); and with it off no app gets a GPS fix (forGps: the map, a check-in pin).
   */
  locationSwitch: {
    title: 'Turn on Location to find radios',
    body: `On this Android version, your phone only finds Bluetooth radios with Location turned on. ${APP_NAME} doesn’t use it to track you.`,
    open: 'Open Location settings',
    forGps: {
      title: 'Location is off',
      body: `Your phone’s Location is turned off, so ${APP_NAME} can’t find where you are. Turn it on, then try again.`,
    },
  },
  /** No fix close and fresh enough to pin a spot within the wait (PIN_FIX_LIMITS). */
  pinFix: {
    title: 'Still looking for a close GPS fix',
    body: 'Your phone’s position is too rough or too old to pin your spot. Step out under open sky, away from buildings and heavy cover, then try again.',
  },
  /**
   * Android only: battery optimisation can close the app with the screen off, taking the radio
   * link (and so texts and alerts) with it. iOS has no such switch: its Bluetooth background mode
   * keeps the link (the same outcome).
   */
  battery: {
    askTitle: 'Keep your radio link with the screen off?',
    why: `With the screen off, Android’s battery saving can close ${APP_NAME} and drop the link to your radio, so texts and alerts stop. Let ${APP_NAME} run in the background: it only keeps the Bluetooth link open, and your radio does the long-range work.`,
    deniedTitle: `Battery saving can still close ${APP_NAME}`,
    deniedBody: `In your phone’s Settings, open Battery for ${APP_NAME} and choose Unrestricted (on some phones, Don’t optimise).`,
    warningTitle: 'Battery saving may cut your radio link',
    warning: `With the screen off, Android can close ${APP_NAME} to save battery, and texts and alerts stop until you open it.`,
    allow: 'Allow in background',
  },
} as const;
