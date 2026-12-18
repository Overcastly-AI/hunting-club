// The app's theme objects (ui.ts uiThemes): each theme's colours, effects, radii, type scale and
// controls, and the type scale at the system text size.
import { RED } from './redLight';
import { themes, type Theme, type ThemeColorToken, type ThemeName } from './theme';
import { uiControl, type UiControlName } from './uiControls';
import type { Responsive } from './uiResponsive';
import {
  UI_COLOR_VARIABLES,
  UI_EFFECT_COLORS,
  UI_EFFECT_VARIABLES,
  type UiColorName,
  type UiEffectName,
  uiRadius,
  uiTextScale,
  type UiTextStyle,
  type UiTextStyleName,
} from './uiTokens';
import { uiEffects } from './uiEffects';

/** One theme as the app reads it: shadcn names, effects, radii, and the touch type and control sizes. */
export interface UiTheme {
  /** Which theme this is (the map's picture follows it: `mapPictures[ui.name]`). */
  readonly name: ThemeName;
  readonly colorScheme: Theme['colorScheme'];
  /**
   * By shadcn variable name: `background`, `card`, `primary-foreground`, … and the effect
   * colours (`hud`, `hud-border`, `scrim`). Typed by name, so a missing colour fails typecheck.
   */
  readonly colors: Readonly<Record<UiColorName, string>>;
  readonly effects: Readonly<Record<UiEffectName, string>>;
  readonly radius: typeof uiRadius;
  readonly text: {
    readonly [K in UiTextStyleName]: Omit<UiTextStyle, 'size' | 'lineHeight'> & {
      readonly size: number;
      readonly lineHeight: number;
    };
  };
  readonly control: { readonly [K in UiControlName]: number };
  /**
   * The strip painted behind the phone's status bar (the top safe-area inset), or null where the
   * page itself shows through it. See STATUS_BAR_BAND.
   */
  readonly statusBarBand: string | null;
  /**
   * What `text` is scaled by: 1 for the theme as built, the Text size setting's factor for one
   * made by `scaleUiText` (the app scales its stylesheets' type by it too).
   */
  readonly textScale: number;
}

/** A theme's colours by shadcn variable name (the theme tokens only, not the effect colours). */
export function uiColors(theme: Theme): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [token, names] of Object.entries(UI_COLOR_VARIABLES) as [
    ThemeColorToken,
    readonly string[],
  ][]) {
    for (const name of names) out[name] = theme.colors[token];
  }
  return out;
}

/**
 * The band behind the phone's status bar, by theme. Red light paints it ember (RED.ember), so the
 * dark clock, battery and signal (statusBarStyleOf) sit on a dim red rather than on the near-black
 * page, and the top of every screen reads as the same strip (Design ruling, 2026-12-18). The other
 * themes draw no band: their pages run under the bar.
 */
const STATUS_BAR_BAND: Readonly<Record<ThemeName, string | null>> = {
  dark: null,
  light: null,
  red: RED.ember,
};

const mapValues = <T, U>(o: Record<string, T>, f: (v: T) => U) =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => [k, f(v)]));

/** The effect colours by variable name (`hud`, `hud-border`, `scrim`). */
const uiEffectColors = (theme: Theme) =>
  Object.fromEntries(UI_EFFECT_COLORS.map((k) => [UI_EFFECT_VARIABLES[k], theme.effects[k]]));

function uiTheme(name: ThemeName): UiTheme {
  const theme: Theme = themes[name];
  return {
    name,
    colorScheme: theme.colorScheme,
    colors: { ...uiColors(theme), ...uiEffectColors(theme) } as UiTheme['colors'],
    effects: uiEffects(theme) as UiTheme['effects'],
    radius: uiRadius,
    text: mapValues(uiTextScale, (s: UiTextStyle) => ({
      ...s,
      size: s.size.touch,
      lineHeight: s.lineHeight.touch,
    })) as UiTheme['text'],
    control: mapValues(uiControl, (c: Responsive) => c.touch) as UiTheme['control'],
    statusBarBand: STATUS_BAR_BAND[name],
    textScale: 1,
  };
}

/** The app's theme objects (touch sizes), one per theme; the parity test compares them with theme.css. */
export const uiThemes = {
  dark: uiTheme('dark'),
  light: uiTheme('light'),
  red: uiTheme('red'),
} as const satisfies Record<ThemeName, UiTheme>;

/**
 * `ui` with its type scaled by `factor` (the app's Text size setting, `textScaleFor`): every
 * size and line height, tracking staying in em. Colours, radii and control sizes are the same;
 * rows grow with their text because they set a min height, never a height. `ui` itself at 1.
 */
export function scaleUiText(ui: UiTheme, factor: number): UiTheme {
  if (factor === ui.textScale) return ui;
  const by = factor / ui.textScale;
  return {
    ...ui,
    text: mapValues(ui.text, (s: UiTheme['text'][UiTextStyleName]) => ({
      ...s,
      size: s.size * by,
      lineHeight: s.lineHeight * by,
    })) as UiTheme['text'],
    textScale: factor,
  };
}
