/**
 * The phone app's Text size setting (docs/SPEC.md "Accessibility": support text up to 200%). The
 * hunter follows the phone's own text size (the default), or sets the app's text to a size of its
 * own, from 100% to 200%. Every type style scales with it, never under its own size, so map words
 * stay 13 px or more and body text 16 px or more. No React Native code: the app turns the choice
 * into a factor on its type scale (`textScaleFor`).
 */

/** The largest text the app draws: 200% of each style's size, whatever the phone asks for. */
export const MAX_TEXT_SCALE = 2;

/** Follow the phone, or a fixed size in percent of the type scale. */
export const TEXT_SIZE_PREFERENCES = ['phone', '100', '125', '150', '175', '200'] as const;
export type TextSizePreference = (typeof TEXT_SIZE_PREFERENCES)[number];
export const DEFAULT_TEXT_SIZE_PREFERENCE = 'phone' satisfies TextSizePreference;

/** The setting's name and each choice's words (Settings → Text size). */
export const TEXT_SIZE_LABEL = 'Text size';
export const textSizeChoiceLabel = (preference: TextSizePreference) =>
  preference === 'phone' ? 'Same as my phone' : `${preference}%`;

/**
 * How a Text size choice draws at the phone's own text size `systemFontScale` (React Native's
 * fontScale, which the platform already applies to every Text):
 * - `scale`: the size text comes out at, as a share of its style's size: the phone's size from
 *   100% to 200% when following the phone, else the chosen size. Layout reads this (map labels'
 *   boxes, the tab bar's height).
 * - `factor`: what the app multiplies its type sizes by, so that after the platform's own scaling
 *   text comes out at `scale` (uncapped text past 200% on the phone's setting still follows it).
 * - `maxMultiplier`: the `maxFontSizeMultiplier` for text that must stop at 200% (map words,
 *   the tab bar), so that it too comes out at `scale`.
 */
export function textScaleFor(
  preference: TextSizePreference,
  systemFontScale: number,
): { scale: number; factor: number; maxMultiplier: number } {
  const system = systemFontScale > 0 ? systemFontScale : 1;
  const followed = Math.max(system, 1);
  const target = preference === 'phone' ? followed : Number(preference) / 100;
  const factor = target / system;
  const scale = Math.min(MAX_TEXT_SCALE, factor * system);
  return { scale, factor, maxMultiplier: Math.max(1, MAX_TEXT_SCALE / factor) };
}
