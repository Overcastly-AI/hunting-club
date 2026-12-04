import { ClipboardList } from 'lucide-react-native';
import { Text } from 'react-native';

import { makeUiStyles, uiText } from '../theme';
import { ListRow, ListRowIcon } from '../ui';
import { SHARE_LABELS } from './form';

export const LOG_A_HARVEST = 'Log a harvest';
/** Your harvest log stays on this phone. */
export const HARVEST_PRIVATE = SHARE_LABELS.none;

/**
 * The one Log a harvest row, on the map's sheet and the Club tab's My harvests: its icon, the
 * words and "Private" at the right. It opens the harvest sheet.
 */
export function LogHarvestRow({ onPress }: { onPress: () => void }) {
  const styles = useStyles();
  return (
    <ListRow
      leading={<ListRowIcon icon={ClipboardList} />}
      title={LOG_A_HARVEST}
      trailing={<Text style={styles.aside}>{HARVEST_PRIVATE}</Text>}
      accessibilityLabel={`${LOG_A_HARVEST}. ${HARVEST_PRIVATE}`}
      onPress={onPress}
    />
  );
}

const useStyles = makeUiStyles((ui) => ({
  aside: { ...uiText('small'), color: ui.colors['muted-foreground'] },
}));
