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
   * NSLocationWhenInUseUsageDescription. Location privacy (docs/SPEC.md): shared only while
   * checked in; under the club's Zone only policy, only the property and zone, unless the hunter
   * shows their exact location or their Ask for a Hand is open.
   */
  location: `${APP_NAME} uses your phone’s location to put you on the map and center the map on you. It stays on this phone unless you are checked in: then your party or club sees where you are. If your club shares zones only, they see just the property and zone you are in, unless you show your exact location or ask for a hand.`,
  /** NSBluetoothAlwaysUsageDescription. */
  bluetooth: `${APP_NAME} uses Bluetooth to find your radio and talk to it, so you can text and share your location with your party with no cell service. It does not use Bluetooth to find your location.`,
  /** NSCameraUsageDescription. */
  camera: `${APP_NAME} uses the camera only to scan the QR code on another hunter’s phone or your club’s invite. No photos are taken or saved.`,
} as const;

/**
 * What a permission or phone setting that is off stops, and how to put it right: the warnings the
 * app shows after the first ask (the map's status card, the radio blocks, onboarding). Plain words
 * about the field, never the system's own names for things beyond what a hunter sees in Settings.
 */
export const PERMISSION_FIXES = {
  bluetooth: {
    /** Refused (or taken back) in Settings: only Settings can change it. */
    deniedTitle: 'Bluetooth is off for Hunt Club',
    /** How to put it right, in each phone's own Settings words. */
    deniedBody: {
      ios: 'To use your radio, turn on Bluetooth for Hunt Club in your iPhone’s Settings.',
      android:
        'To use your radio, allow Nearby devices (on older phones, Location) for Hunt Club in your phone’s Settings.',
    },
    /** iOS has not asked yet on this phone (a restored backup): the app explains, then asks. */
    neededTitle: 'Allow Bluetooth for your radio',
    needed:
      'Hunt Club needs Bluetooth to reach your radio. Texts and alerts wait until you allow it.',
    allow: 'Allow Bluetooth',
  },
  /** Notifications off, not asked, or iOS "Deliver Quietly": an alert can't wake a locked phone. */
  alerts: {
    title: 'Alerts won’t reach a locked phone',
    denied:
      'Notifications are off for Hunt Club, so an Ask for a Hand or an overdue alert won’t show with the screen off. Allow them in Settings.',
    ask: 'Hunt Club can’t show notifications yet, so an Ask for a Hand or an overdue alert won’t show with the screen off.',
    quiet:
      'Hunt Club alerts arrive quietly, with no sound and nothing on the Lock Screen, so an Ask for a Hand or an overdue alert can be missed.',
    allow: 'Allow alerts',
  },
  /**
   * Android only: battery optimisation can close the app with the screen off, taking the radio
   * link (and so texts and alerts) with it. iOS has no such switch: its Bluetooth background mode
   * keeps the link (the same outcome).
   */
  battery: {
    askTitle: 'Keep your radio link with the screen off?',
    why: 'With the screen off, Android’s battery saving can close Hunt Club and drop the link to your radio, so texts and alerts stop. Let Hunt Club run in the background: it only keeps the Bluetooth link open, and your radio does the long-range work.',
    deniedTitle: 'Battery saving can still close Hunt Club',
    deniedBody:
      'In your phone’s Settings, open Battery for Hunt Club and choose Unrestricted (on some phones, Don’t optimise).',
    warningTitle: 'Battery saving may cut your radio link',
    warning:
      'With the screen off, Android can close Hunt Club to save battery, and texts and alerts stop until you open it.',
    allow: 'Allow in background',
  },
} as const;
