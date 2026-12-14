/** The mark's colours, drawing area and masters by size (logo.ts). */
import { darkTheme } from './theme.ts';

/** The logo's colors, named, each one an existing theme token (Field, the dark theme). */
export const LOGO_COLORS = {
  /** The icon plate. */
  logoBg: darkTheme.colors.plate,
  /** The plate's lower edge (a soft vertical gradient from logoBg). */
  logoBgRaised: darkTheme.colors.raised,
  /** Contours and the party's light dots. */
  logoLine: darkTheme.colors.text,
  /** You: hunter orange (BLAZE). */
  logoYou: darkTheme.colors.accent,
} as const;

/** Drawing area of the mark (viewBox units); 1024 px icons are 16 px per unit. */
export const LOGO_VIEWBOX = 64;

/** The largest icon size, in pixels, drawn from the `small` master (Design: 87 px and below). */
export const LOGO_SMALL_MAX_PX = 87;
export type LogoVariant = 'master' | 'small' | 'favicon32' | 'favicon16';
