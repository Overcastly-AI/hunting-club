// The tab bar's theme under the Map tab: the map's surfaces' theme, as the web's tab bar under My
// club's map (Shell's ShellMapSurface).
import type { ThemeName } from '@huntclub/design';
import { usePathname } from 'expo-router';
import { createContext, useContext, useEffect } from 'react';

import { useThemeName } from '../theme';

/**
 * Sets the Map tab's surfaces' theme (design `surfaceTheme`: Red light's reds, Night Scout's dark;
 * the app's on the other styles), or null once its map is gone. The tab layout provides it;
 * outside it, it does nothing.
 */
export const TabBarMapSurface = createContext<(theme: ThemeName | null) => void>(() => undefined);

/**
 * While the Map tab's map shows, the tab bar under it takes its surfaces' theme, so no light
 * strip sits under a night map (UI Director's review of PR 370, 2026-12-11), iOS and Android alike.
 */
export function usePublishTabBarMapSurface(theme: ThemeName) {
  const set = useContext(TabBarMapSurface);
  useEffect(() => {
    set(theme);
    return () => set(null);
  }, [set, theme]);
}

/** The Map tab's path (its route is the tabs' `index`). */
export const MAP_TAB_PATH = '/';

/**
 * The theme the tab bar draws in: the map's surfaces' (`mapSurface`, as published) while the Map
 * tab shows, the app's on every other tab.
 */
export function useTabBarTheme(mapSurface: ThemeName | null): ThemeName {
  const app = useThemeName();
  const onMap = usePathname() === MAP_TAB_PATH;
  return onMap && mapSurface ? mapSurface : app;
}
