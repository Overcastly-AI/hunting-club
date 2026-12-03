import type { UiColorName } from '@huntclub/design';
import {
  CircleAlert,
  CircleCheck,
  Info,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react-native';

/**
 * The status tones Badge and Alert share (redesign spec 1.2): each has its text colour and tint
 * (shadcn variable names) and an icon, so status is never colour alone.
 */
export const TONES = {
  success: { color: 'success', tint: 'success-tint', icon: CircleCheck },
  warning: { color: 'warning', tint: 'warning-tint', icon: TriangleAlert },
  info: { color: 'info', tint: 'info-tint', icon: Info },
  destructive: { color: 'destructive', tint: 'destructive-tint', icon: CircleAlert },
} as const satisfies Record<string, { color: UiColorName; tint: UiColorName; icon: LucideIcon }>;
export type Tone = keyof typeof TONES;
