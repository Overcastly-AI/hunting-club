// Icon sizes and status tones from the 2026-11-26 brief, sections 4 to 6, in git history of
// docs/UI_REDESIGN.md, shared by the app and the web. Only the sizes and colour pairs are shared;
// each platform draws its own components. Control sizes are the kit's (`uiControl`, ui.ts).
import type { ThemeColorToken } from './theme';

/** Lucide icon sizes (stroke 2): inline 16, controls 20, tab and map controls 24, empty states 48. */
export const ICON_SIZE = { sm: 16, md: 20, lg: 24, empty: 48 } as const;

/** Badge, Banner and StatusPill tones. Status is never colour alone: each has an icon and a word. */
export const STATUS_TONES = ['success', 'warning', 'danger', 'info', 'neutral'] as const;
export type StatusTone = (typeof STATUS_TONES)[number];

/**
 * Text (and icon) colour and background of each tone. The tinted pairs are in
 * THEME_CONTRAST_RULES (status text on its own tint); neutral is secondary text on raised.
 */
export const STATUS_TONE_COLORS = {
  success: { foreground: 'success', background: 'successTint' },
  warning: { foreground: 'warning', background: 'warningTint' },
  danger: { foreground: 'danger', background: 'dangerTint' },
  info: { foreground: 'info', background: 'infoTint' },
  neutral: { foreground: 'textSecondary', background: 'raised' },
} as const satisfies Record<
  StatusTone,
  { foreground: ThemeColorToken; background: ThemeColorToken }
>;
