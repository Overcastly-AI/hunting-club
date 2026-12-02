// How the screenshot driver (scripts/android-screenshots.ts) opens the debug build, an Expo dev
// client, on the local Metro with nothing of the dev client over the app. The launcher's reserved
// `__expo_*` params (expo-dev-menu's ExpoLauncherUrl, applied by expo-dev-launcher before the app
// loads) turn off, for that app process only:
// - the onboarding tour (`disable_onboarding`, kept in the dev menu's settings);
// - the dev menu opening at launch (`disable_auto_launch`): its `showsAtLaunch` setting starts
//   true on a fresh install and is cleared only once the menu has shown, which is why the first
//   pass's shots had the menu open over the app and later passes did not;
// - the floating Tools button (`disable_fab`), drawn over the top right corner.
// They never reach the app, and a later deep link in the same process keeps them.

/** The reserved launch params, each set to 1. */
export const DEV_CLIENT_OFF = ['disable_onboarding', 'disable_auto_launch', 'disable_fab'] as const;

/** The dev launcher's own host: a launch link for it, not a deep link into the app. */
const LAUNCHER_HOST = 'expo-development-client';

/** The link that opens the app's JavaScript from `bundlerUrl` with the dev client's menu and button off. */
export function devClientLaunchUrl(scheme: string, bundlerUrl: string): string {
  const params = new URLSearchParams({ url: bundlerUrl });
  for (const name of DEV_CLIENT_OFF) params.set(`__expo_${name}`, '1');
  return `${scheme}://${LAUNCHER_HOST}/?${params.toString()}`;
}
