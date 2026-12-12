// The theme the page is drawn in right now, for what paints its own colours rather than reading
// the tokens (the map's style: Hunt Topo by day, Night Scout in the dark): the reader's choice
// (data-theme, preference.ts; none is System), resolved against the device's prefers-color-scheme
// as the stylesheet resolves it and as the app resolves the phone's appearance (resolveTheme).
import {
  resolveTheme,
  THEME_ATTRIBUTE,
  THEME_PREFERENCES,
  type ThemePreference,
} from '@huntclub/design/theme';
import { useMediaQuery } from '@huntclub/ui/hooks/use-media-query';
import { useEffect, useState } from 'react';

export type ColorTheme = 'dark' | 'light';

/** The forced theme on <html>, else System (no attribute, or one we do not know). */
const chosen = (): ThemePreference => {
  const value =
    typeof document === 'undefined' ? null : document.documentElement.getAttribute(THEME_ATTRIBUTE);
  return (THEME_PREFERENCES as readonly (string | null)[]).includes(value)
    ? (value as ThemePreference)
    : 'system';
};

export function useColorTheme(): ColorTheme {
  const deviceLight = useMediaQuery('(prefers-color-scheme: light)');
  const [choice, setChoice] = useState(chosen);
  useEffect(() => {
    const observer = new MutationObserver(() => setChoice(chosen()));
    observer.observe(document.documentElement, { attributeFilter: [THEME_ATTRIBUTE] });
    return () => observer.disconnect();
  }, []);
  // The web offers no red light, so the choice resolves to dark or light.
  return resolveTheme(choice, deviceLight ? 'light' : 'dark') as ColorTheme;
}
