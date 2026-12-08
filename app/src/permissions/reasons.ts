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
