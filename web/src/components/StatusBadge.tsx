import type { StatusTone } from '@huntclub/design';
import { MEMBER_ROLE_LABELS, SUBSCRIPTION_STATUS_LABELS } from '@huntclub/shared/enums';
import { Badge } from '@huntclub/ui/components/badge';
import {
  CircleAlert,
  CircleCheck,
  CircleMinus,
  Clock,
  ShieldCheck,
  Sparkles,
  User,
  type LucideIcon,
} from 'lucide-react';
import type { ComponentProps } from 'react';
import { TONE_BADGE } from '../shell/tones';

/**
 * The statuses the admin shows, each with its tone, icon and word (status is never colour
 * alone). Roles and subscription statuses use the shared words, so a Badge and a table cell
 * never differ.
 */
export const STATUSES = {
  active: { tone: 'success', icon: CircleCheck, label: SUBSCRIPTION_STATUS_LABELS.active },
  trial: { tone: 'warning', icon: Clock, label: SUBSCRIPTION_STATUS_LABELS.trialing },
  ending: { tone: 'warning', icon: Clock, label: 'Ending' },
  pastDue: { tone: 'danger', icon: CircleAlert, label: SUBSCRIPTION_STATUS_LABELS.past_due },
  admin: { tone: 'info', icon: ShieldCheck, label: MEMBER_ROLE_LABELS.admin },
  new: { tone: 'info', icon: Sparkles, label: 'New' },
  member: { tone: 'neutral', icon: User, label: MEMBER_ROLE_LABELS.member },
  inactive: { tone: 'neutral', icon: CircleMinus, label: 'Inactive' },
} as const satisfies Record<string, { tone: StatusTone; icon: LucideIcon; label: string }>;
export type Status = keyof typeof STATUSES;

/** One of the admin's statuses as a tone Badge: its icon and its word. */
export function StatusBadge({
  status,
  ...props
}: { status: Status } & Omit<ComponentProps<typeof Badge>, 'variant' | 'children'>) {
  const { tone, icon: Icon, label } = STATUSES[status];
  return (
    <Badge variant={TONE_BADGE[tone]} {...props}>
      <Icon aria-hidden />
      {label}
    </Badge>
  );
}
