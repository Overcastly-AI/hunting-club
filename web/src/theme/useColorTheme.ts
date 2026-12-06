// The theme the page is drawn in right now, for what paints its own colours rather than reading
// the tokens (the map's style: Hunt Topo by day, Night Scout in the dark): the reader's choice
// (data-theme, preference.ts), else the device's, which the stylesheet follows the same way
// (dark unless the device asks for light).
import { THEME_ATTRIBUTE } from '@huntclub/design';
import { useMediaQuery } from '@huntclub/ui/hooks/use-media-query';
import { useEffect, useState } from 'react';

export type ColorTheme = 'dark' | 'light';

const chosen = (): string | null =>
  typeof document === 'undefined' ? null : document.documentElement.getAttribute(THEME_ATTRIBUTE);

export function useColorTheme(): ColorTheme {
  const deviceLight = useMediaQuery('(prefers-color-scheme: light)');
  const [choice, setChoice] = useState(chosen);
  useEffect(() => {
    const observer = new MutationObserver(() => setChoice(chosen()));
    observer.observe(document.documentElement, { attributeFilter: [THEME_ATTRIBUTE] });
    return () => observer.disconnect();
  }, []);
  if (choice === 'light' || choice === 'dark') return choice;
  return deviceLight ? 'light' : 'dark';
}
