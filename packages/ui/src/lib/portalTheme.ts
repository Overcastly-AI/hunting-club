// The theme portalled content takes (`data-theme`), from the part of the page it opened in.
import { THEME_ATTRIBUTE } from '@huntclub/design/theme';
import { createContext, useContext } from 'react';

/**
 * The theme a part of the page is drawn in under its own `data-theme` (the surfaces over a night
 * map style: Red light's reds, Night Scout's dark; @huntclub/design `surfaceTheme`), so what a
 * popover, menu, tooltip or modal inside it portals out to the page takes that theme too, not the
 * page's. None: they take the page's.
 */
export const PortalTheme = createContext<string | null>(null);
/** The portalled content's `data-theme` (PortalTheme), to spread onto it before its own props. */
export const usePortalTheme = (): Record<string, string> => {
  const theme = useContext(PortalTheme);
  return theme ? { [THEME_ATTRIBUTE]: theme } : {};
};
