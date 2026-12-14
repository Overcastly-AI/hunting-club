// The dawn scene's paints and drawing area (dawnScene.ts): every token it paints, at its opacity,
// and what text may sit on.
import type { ColorToken } from './colors';

/** Drawing area in viewBox units. The page scales it to cover the hero, anchored at the bottom. */
export const DAWN_VIEW = { width: 1600, height: 900 } as const;

/** A token at an opacity. Everything the scene paints is one of these. */
export interface Paint {
  token: ColorToken;
  opacity: number;
}

/**
 * Every paint in the scene, back to front. Tests hold the text tokens to MIN_TEXT_CONTRAST on
 * the paints text can sit on (DAWN_TEXT_BACKDROPS).
 */
export const DAWN_PAINTS = {
  /** The sky is the page colour with first light in it: a wash of the control outline grey. */
  skyBase: { token: 'surface', opacity: 1 },
  // 0.2 keeps second-line text at 4.5:1 under the glow with the redesign's darker textSecondary.
  skyLight: { token: 'controlBorder', opacity: 0.2 },
  /** Three wide rings of light round the sun; they stack, so the sky warms towards it. */
  glow: { token: 'accent', opacity: 0.06 },
  /** The sun itself: the one solid piece of accent in the picture. */
  sun: { token: 'accent', opacity: 0.85 },
  farRidge: { token: 'surface', opacity: 0.45 },
  fog: { token: 'textSecondary', opacity: 0.09 },
  midRidge: { token: 'surface', opacity: 0.8 },
  nearGround: { token: 'surface', opacity: 1 },
  foreground: { token: 'mapHalo', opacity: 1 },
} as const satisfies Record<string, Paint>;

/** How many glow rings overlap at most outside the innermost one (where text may reach). */
export const DAWN_GLOW_RINGS = 3;

/**
 * The lightest things text can sit on: plain sky, and sky under all but the innermost glow
 * ring. Text stays out of the innermost ring and off the sun (they are low and to the right,
 * behind the doe); the layout rules in docs/BACKGROUND_LOOP.md say where.
 * The middle of the picture holds the doe and the sun, because a phone shows only the middle.
 */
export const DAWN_TEXT_BACKDROPS: readonly { base: ColorToken; over: readonly Paint[] }[] = [
  { base: 'surface', over: [DAWN_PAINTS.skyLight] },
  {
    base: 'surface',
    over: [
      DAWN_PAINTS.skyLight,
      ...Array.from({ length: DAWN_GLOW_RINGS - 1 }, () => DAWN_PAINTS.glow),
    ],
  },
];
