// A theme's effect variables, by shadcn name (ui.ts): the app's theme object and the web's
// theme.css both carry them. Internal to the design package.
import type { Theme, ThemeEffects } from './theme';
import { UI_EFFECT_VARIABLES } from './uiTokens';

export function uiEffects(theme: Theme): Record<string, string> {
  return Object.fromEntries(
    (Object.entries(UI_EFFECT_VARIABLES) as [keyof ThemeEffects, string][]).map(([k, name]) => [
      name,
      theme.effects[k],
    ]),
  );
}
