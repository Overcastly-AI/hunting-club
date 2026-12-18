import type { FontSource } from 'expo-font';

import { UI_BRAND_WEIGHT, UI_FONT_FACES } from '@huntclub/design';

/** What Metro gives for a bundled font file (require is untyped): its asset source. */
const font = (required: unknown) => required as FontSource;

/**
 * Font files to load with expo-font, keyed by the family name the theme uses: the static
 * 400/500/600 Archivo cuts, and the wordmark's 800 (UI_BRAND_WEIGHT), one family per weight
 * (UI_FONT_FACES), which every text style draws with (uiText). All bundled: no network fetch. The variable Archivo file stays in assets/fonts as the cuts' source and
 * for the web and site builds, but the app does not load or bundle it.
 */
export const fontSources: Record<(typeof UI_FONT_FACES)[keyof typeof UI_FONT_FACES], FontSource> = {
  [UI_FONT_FACES[400]]: font(require('../../assets/fonts/Archivo-Regular.ttf')),
  [UI_FONT_FACES[500]]: font(require('../../assets/fonts/Archivo-Medium.ttf')),
  [UI_FONT_FACES[600]]: font(require('../../assets/fonts/Archivo-SemiBold.ttf')),
  [UI_FONT_FACES[UI_BRAND_WEIGHT]]: font(require('../../assets/fonts/Archivo-ExtraBold.ttf')),
};
