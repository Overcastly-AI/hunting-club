import type { AppThemePreference } from '@huntclub/design';

/**
 * Every word Settings shows about how the app looks: Theme and Text size (the choices' own
 * names are in @huntclub/design, shared with the web). Plain language; nothing about radios.
 */
export const settingsCopy = {
  theme: {
    /** A second line under the choices that need one. */
    detail: {
      system: 'Follows your phone’s light or dark setting.',
      red: 'Deep red on black, to keep your night vision before dawn.',
    } satisfies Partial<Record<AppThemePreference, string>>,
  },
  textSize: {
    detail: 'Sizes every word in the app, from its own size up to twice as large.',
    /** The line drawn at the chosen size, under the choices. */
    sample: 'Dale B. at Creek Stand, heard 2 min ago',
  },
} as const;
