import { APP_LABELS } from '@huntclub/shared';
import { Map as MapIcon, MessageSquare, Users, type LucideIcon } from 'lucide-react-native';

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
