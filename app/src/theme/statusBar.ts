import type { ThemeName } from '@huntclub/design';
import type { StatusBarStyle } from 'expo-status-bar';
import type { Appearance } from 'react-native';

import type { UiTheme } from './ui';

/**
 * The phone's status bar icons (clock, battery, signal) in a theme, drawn over the page's
 * `--background` (edge-to-edge on Android, as on iOS): dark icons on daylight, light on the field
 * theme. Red light draws nothing white, so its icons are dark too, on its ember band
 * (`ui.statusBarBand`, ui/statusBarBand.tsx), so the status bar gives off no light before dawn
 * (UI Director and Design ruling, 2026-12-18). Dark icons
 * rather than a hidden bar: hiding it changes the top safe area (Android always, iPhones without a
 * notch), so screens would jump when the theme changes, and differently on each platform.
 */
export function statusBarStyleOf(ui: Pick<UiTheme, 'name' | 'colorScheme'>): StatusBarStyle {
  if (ui.name === 'red') return 'dark';
  return ui.colorScheme === 'dark' ? 'light' : 'dark';
}

/** What the app tells the phone its appearance is (Appearance.setColorScheme's argument). */
export type SystemSchemeOverride = Parameters<typeof Appearance.setColorScheme>[0];

/**
 * The appearance the app asks the phone to draw its own parts in (the keyboard, a text field's
 * menus, the date picker): dark in red light, which has no light page to follow and must give off
 * no white or blue light (UI audit, 2026-12-18); otherwise the phone's own setting
 * ('unspecified'), which the System theme follows.
 */
export function systemSchemeOf(name: ThemeName): SystemSchemeOverride {
  return name === 'red' ? 'dark' : 'unspecified';
}
