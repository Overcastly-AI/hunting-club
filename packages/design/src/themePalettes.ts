/** The three themes' values (theme.ts): field (dark), daylight and red light. */
import { RED } from './redLight.ts';
import { HUD_ALPHA, type Theme, withAlpha } from './themeShape.ts';

/** Hunter orange: the same fill in both themes. */
const BLAZE = '#FF7A1F';
const BLAZE_HOVER = '#FF8F40';

/** Near-black text on orange (7.3:1). */
const ON_BLAZE = '#160E06';
const WHITE = '#FFFFFF';

/**
 * The property line and its casing, the same in both themes: hi-vis yellow-green, the colour of
 * a safety vest and of boundary flagging, over a dark casing (UI Director, 2026-12-06: the white
 * line read as a road on Hybrid). Nothing else on the map is this colour: roads are white and
 * grey, federal public land a deeper gold fill, zones violet, shared marks pink, you orange.
 */
const MAP_LINE = '#CCFF00';
const MAP_CASING = '#0A0C0B';

/** Field (dark) values that more than one token uses. */
const FIELD = {
  canvas: MAP_CASING,
  plate: '#121614',
  raised: '#1A1F1C',
  ink: '#ECEEEC',
  green: '#4ADE80',
  gold: '#F5C04E',
  sky: '#8EC5FF',
  onRed: '#1A0503',
} as const;

/** A QR code's plate in dark and daylight: the field ink, qrSvg's own quiet zone colour. */
const QR_PLATE = FIELD.ink;

/** Field (dark): a loden-tinted charcoal ladder (redesign spec 1.2). The default. */
export const darkTheme = {
  colorScheme: 'dark',
  colors: {
    canvas: FIELD.canvas,
    plate: FIELD.plate,
    raised: FIELD.raised,
    pressed: '#232925',
    borderSubtle: '#252B28',
    borderControl: '#6F7A74',
    text: FIELD.ink,
    textSecondary: '#9CA6A0',
    textTertiary: '#8F9993',
    accent: BLAZE,
    accentHover: BLAZE_HOVER,
    accentBorder: BLAZE,
    onAccent: ON_BLAZE,
    accentText: BLAZE_HOVER,
    focusRing: BLAZE_HOVER,
    success: FIELD.green,
    successTint: '#13251A',
    onSuccess: FIELD.canvas,
    fresh: FIELD.green,
    stale: FIELD.gold,
    warning: FIELD.gold,
    warningTint: '#2A2310',
    // A touch lighter than alert, so it still reads as text on a pressed fill.
    danger: '#F2655A',
    dangerTint: '#331A18',
    onDanger: FIELD.onRed,
    alert: '#FF5A4E',
    onAlert: FIELD.onRed,
    info: FIELD.sky,
    infoTint: '#15212C',
    wind: FIELD.sky,
    mapLine: MAP_LINE,
    mapCasing: MAP_CASING,
    tooltip: FIELD.raised,
    onTooltip: FIELD.ink,
    qrPlate: QR_PLATE,
  },
  effects: {
    shadowXs: '0 1px 2px rgba(0, 0, 0, 0.4)',
    shadowMd: '0 4px 12px rgba(0, 0, 0, 0.45), 0 0 0 1px rgba(0, 0, 0, 0.5)',
    shadowLg: '0 8px 24px rgba(0, 0, 0, 0.35)',
    shadowSheet: '0 -8px 24px rgba(0, 0, 0, 0.28)',
    scrim: 'rgba(0, 0, 0, 0.6)',
    hud: withAlpha(FIELD.plate, HUD_ALPHA),
    hudBorder: 'rgba(255, 255, 255, 0.1)',
  },
} as const satisfies Theme;

/** Daylight values that more than one token uses. */
const DAYLIGHT = {
  blue: '#1B5EA6',
  canvas: '#F6F7F5',
  ink: '#0E1412',
} as const;

/**
 * Daylight (light): clean white on a faint grey-green page, body text at 7:1 or better on every
 * surface. Not cream.
 */
export const lightTheme = {
  colorScheme: 'light',
  colors: {
    canvas: DAYLIGHT.canvas,
    plate: WHITE,
    raised: '#EFF1EE',
    pressed: '#E6E9E5',
    borderSubtle: '#E0E4DF',
    borderControl: '#7A847F',
    text: DAYLIGHT.ink,
    // 7:1 or better on every daylight surface, like body text (DAYLIGHT_BODY_TOKENS).
    textSecondary: '#424D48',
    textTertiary: '#56615B',
    accent: BLAZE,
    accentHover: BLAZE_HOVER,
    // A deeper orange edge (3:1 on white) instead of an ink outline around orange.
    accentBorder: '#C4540C',
    onAccent: ON_BLAZE,
    accentText: '#A8420A',
    focusRing: '#B84D0A',
    // Darker than fresh: success text sits on every surface, fresh text only on a plate.
    success: '#0F6B3A',
    successTint: '#E1F1E6',
    onSuccess: WHITE,
    fresh: '#157F3C',
    stale: '#8A6200',
    warning: '#6B4C00',
    warningTint: '#FBEBC0',
    danger: '#B3261E',
    dangerTint: '#FAE3E0',
    onDanger: WHITE,
    alert: '#C2281C',
    onAlert: WHITE,
    info: DAYLIGHT.blue,
    infoTint: '#E1EBF6',
    wind: DAYLIGHT.blue,
    mapLine: MAP_LINE,
    mapCasing: MAP_CASING,
    tooltip: DAYLIGHT.ink,
    onTooltip: DAYLIGHT.canvas,
    qrPlate: QR_PLATE,
  },
  effects: {
    shadowXs: '0 1px 2px rgba(0, 0, 0, 0.05)',
    shadowMd: '0 4px 12px rgba(0, 0, 0, 0.1), 0 0 0 1px rgba(0, 0, 0, 0.04)',
    shadowLg: '0 8px 24px rgba(0, 0, 0, 0.16)',
    shadowSheet: '0 -8px 24px rgba(0, 0, 0, 0.12)',
    scrim: 'rgba(0, 0, 0, 0.4)',
    hud: withAlpha(WHITE, HUD_ALPHA),
    hudBorder: 'rgba(0, 0, 0, 0.1)',
  },
} as const satisfies Theme;

/**
 * Red light (night): the app before dawn. Surfaces are a near-black ladder warmed with red; every
 * word, edge and mark is a red, the brightest of them about a quarter of white's luminance, so
 * nothing on the screen spoils night vision. Status cannot lean on colour here (it never does: an
 * icon and a word go with it, and the freshness ring is solid or broken). Ask for a Hand keeps
 * its own lantern tone, the warmest red of the set, with its hand and its words; never a siren.
 * The phone app only (Settings → Theme); the web admin is not used in the field.
 */
export const redTheme = {
  colorScheme: 'dark',
  colors: {
    canvas: RED.canvas,
    plate: RED.plate,
    raised: RED.raised,
    pressed: '#210707',
    borderSubtle: RED.ember,
    borderControl: RED.line,
    text: RED.ink,
    textSecondary: RED.quiet,
    textTertiary: '#EE2E1C',
    accent: RED.blaze,
    accentHover: RED.ink,
    accentBorder: RED.blaze,
    onAccent: RED.deep,
    accentText: RED.ink,
    focusRing: RED.ink,
    success: RED.quiet,
    successTint: RED.tint,
    onSuccess: RED.canvas,
    fresh: RED.quiet,
    stale: '#C8301F',
    warning: '#FF6A3D',
    warningTint: '#2A0B06',
    danger: '#FF3F2E',
    dangerTint: '#2E0806',
    onDanger: RED.deep,
    alert: '#FF2A17',
    onAlert: RED.deep,
    info: RED.quiet,
    infoTint: RED.tint,
    wind: '#D82818',
    mapLine: RED.line,
    mapCasing: RED.canvas,
    tooltip: RED.raised,
    onTooltip: RED.ink,
    // Nothing white before dawn: its brightest red, still light behind the code's dark modules.
    qrPlate: RED.ink,
  },
  effects: {
    shadowXs: '0 1px 2px rgba(0, 0, 0, 0.5)',
    shadowMd: '0 4px 12px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(0, 0, 0, 0.6)',
    shadowLg: '0 8px 24px rgba(0, 0, 0, 0.5)',
    shadowSheet: '0 -8px 24px rgba(0, 0, 0, 0.4)',
    scrim: 'rgba(0, 0, 0, 0.7)',
    hud: withAlpha(RED.plate, HUD_ALPHA),
    hudBorder: 'rgba(255, 51, 34, 0.18)',
  },
} as const satisfies Theme;
