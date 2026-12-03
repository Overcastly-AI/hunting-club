import type { StatusTone } from '@huntclub/design';
import type { badgeVariants } from '@huntclub/ui/components/badge';
import type { VariantProps } from 'class-variance-authority';

/** Each status tone's Badge (an icon and a word on the tone's tint). */
export const TONE_BADGE: Record<
  StatusTone,
  NonNullable<VariantProps<typeof badgeVariants>['variant']>
> = {
  success: 'success',
  warning: 'warning',
  danger: 'destructive',
  info: 'info',
  neutral: 'secondary',
};

/** Each status tone's dot fill (on an avatar or an icon; the status word is always written too). */
export const TONE_DOT: Record<StatusTone, string> = {
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-destructive',
  info: 'bg-info',
  neutral: 'bg-muted-foreground',
};
