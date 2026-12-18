import type { StatusBarStyle } from 'expo-status-bar';

import type { UiTheme } from './ui';

/**
 * The phone's status bar icons (clock, battery, signal) in a theme, drawn over the page's
 * `--background` (edge-to-edge on Android, as on iOS): dark icons on daylight, light on the field
 * theme. Red light draws nothing white, so its icons are dark too: near-black on its near-black
 * page, so the status bar gives off no light before dawn (UI Director, 2026-12-18). Dark icons
 * rather than a hidden bar: hiding it changes the top safe area (Android always, iPhones without a
 * notch), so screens would jump when the theme changes, and differently on each platform.
 */
export function statusBarStyleOf(ui: Pick<UiTheme, 'name' | 'colorScheme'>): StatusBarStyle {
  if (ui.name === 'red') return 'dark';
  return ui.colorScheme === 'dark' ? 'light' : 'dark';
}
