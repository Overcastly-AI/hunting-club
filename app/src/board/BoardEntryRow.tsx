import { Lock, Tablet } from 'lucide-react-native';
import { router } from 'expo-router';

import { BOARD_ROUTE } from '../club/routes';
import { useUiTheme } from '../theme';
import { ListRow, ListRowIcon } from '../ui';
import { ControlIcon } from '../ui/icon';
import { boardCopy } from './copy';

/**
 * How the Club tab offers the clubhouse board: `open` (one tap to Board mode) for anyone in a
 * club whose signed entitlement is on, admin or not, offline too; `clubPlan` locked for a free
 * hunter or a club not signed in to yet; `paused` locked once the club's plan has lapsed.
 */
export type BoardEntry = 'open' | 'clubPlan' | 'paused';

/** A club's board entry, from what the Club tab already knows of it (featuresOn: its entitlement). */
export function boardEntry(club: { featuresOn: boolean; synced: boolean }): BoardEntry {
  if (club.featuresOn) return 'open';
  return club.synced ? 'paused' : 'clubPlan';
}

/**
 * The Clubhouse board row: open, it shows a chevron and opens Board mode; locked, a lock sits where
 * the chevron would and the second line says why. Never a purchase button or checkout link.
 */
export function BoardEntryRow({ entry }: { entry: BoardEntry }) {
  const ui = useUiTheme();
  if (entry === 'open')
    return (
      <ListRow
        leading={<ListRowIcon icon={Tablet} />}
        title={boardCopy.title}
        detail={boardCopy.entryHint}
        chevron
        accessibilityLabel={`${boardCopy.title}. ${boardCopy.entryHint}`}
        onPress={() => router.push(BOARD_ROUTE)}
      />
    );
  const detail = entry === 'paused' ? boardCopy.lockedPaused : boardCopy.lockedClubPlan;
  return (
    <ListRow
      leading={<ListRowIcon icon={Tablet} />}
      title={boardCopy.title}
      detail={detail}
      trailing={
        <ControlIcon icon={Lock} size={ui.control.icon} color={ui.colors['muted-foreground']} />
      }
      accessibilityLabel={`${boardCopy.title}, ${boardCopy.locked}. ${detail}`}
    />
  );
}
