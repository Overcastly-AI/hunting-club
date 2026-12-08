import { APP_LABELS } from '@huntclub/shared';
import { Map as MapIcon, MessageSquare, Users, type LucideIcon } from 'lucide-react-native';

import { uiText, type UiTheme } from '../theme';

/** One bottom tab: its route under src/app/(tabs), word label, spoken label and icon. */
export type TabSpec = {
  readonly name: string;
  readonly title: string;
  readonly accessibilityLabel: string;
  readonly icon: LucideIcon;
};

/**
 * The bottom tabs in order: Map, Chat and Club. Every tab has an icon above a word label.
 * Check In is not a tab: it opens from the map's sheet (src/app/check-in.tsx).
 */
export const TABS = [
  { name: 'index', title: 'Map', accessibilityLabel: 'Map', icon: MapIcon },
  { name: 'chat', title: 'Chat', accessibilityLabel: 'Chat', icon: MessageSquare },
  {
    name: 'party',
    title: APP_LABELS.clubTab,
    accessibilityLabel: APP_LABELS.clubTab,
    icon: Users,
  },
] as const satisfies readonly TabSpec[];

export type TabName = (typeof TABS)[number]['name'];

/**
 * A tab's word, the one source for its screen's title too: the Club tab opens a screen titled
 * Club, never a different word (UI review 2026-12-03: it said Party).
 */
export function tabTitle(name: TabName): string {
  return TABS.find((tab) => tab.name === name)!.title;
}

/** Unread counts past this show as "99+" on a tab's badge. */
export const MAX_BADGE_COUNT = 99;

/** A tab badge's text: the unread count, capped ("99+"). */
export function unreadBadgeText(count: number): string {
  return count > MAX_BADGE_COUNT ? `${MAX_BADGE_COUNT}+` : String(count);
}

/** What a screen reader says for a tab: its label, and how many are unread ("Chat, 2 unread"). */
export function tabAccessibilityLabel(label: string, unread: number): string {
  return unread > 0 ? `${label}, ${unread} unread` : label;
}

/**
 * An unread count's look, the one source for the tab bar's badge and every count beside a
 * conversation: 13/500 words in the unread red (the alert token, the only red besides north).
 */
export const unreadBadgeStyle = (ui: UiTheme) => ({
  ...uiText('badge'),
  backgroundColor: ui.colors.alert,
  color: ui.colors['alert-foreground'],
});
