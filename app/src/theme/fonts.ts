import type { FontSource } from 'expo-font';

import { fontFamily, UI_FONT_FACES } from '@huntclub/design';

/**
 * Font files to load with expo-font, keyed by the family name the theme uses: the variable
 * Archivo (the map and the screens not yet on the shadcn port) and the static 400/500/600 cuts
 * the app/src/ui components use, one family per weight (UI_FONT_FACES).
 */
export const fontSources: Record<
  typeof fontFamily | (typeof UI_FONT_FACES)[keyof typeof UI_FONT_FACES],
  FontSource
> = {
  [fontFamily]: require('../../assets/fonts/Archivo-Variable.ttf'),
  [UI_FONT_FACES[400]]: require('../../assets/fonts/Archivo-Regular.ttf'),
  [UI_FONT_FACES[500]]: require('../../assets/fonts/Archivo-Medium.ttf'),
  [UI_FONT_FACES[600]]: require('../../assets/fonts/Archivo-SemiBold.ttf'),
};
