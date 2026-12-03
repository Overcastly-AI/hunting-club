import { uiThemes, type UiTheme } from '@huntclub/design';

import { useTheme } from './ThemeProvider';

/**
 * The redesign's theme object for the app's hand-ported shadcn components
 * (app/src/components/ui, Phase 2): shadcn colour names, effects, radii, and the touch type and
 * control sizes, built from @huntclub/design's theme.ts like the web's theme.css. The parity
 * test (__tests__/uiParity.test.ts) holds the two equal.
 */
export { uiThemes };
export type { UiTheme };

/** The UI theme for the current dark or light theme. */
export function useUiTheme(): UiTheme {
  return uiThemes[useTheme().colorScheme];
}
