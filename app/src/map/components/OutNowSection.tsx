import { joinMeta } from '@huntclub/design';
import { readSignal } from '@huntclub/mesh';
import { ZONE_FRESHNESS_THRESHOLDS_MS, describeFreshness } from '@huntclub/shared';
import { Text, View } from 'react-native';

import { meshSignalWords } from '../../radio/meshSignal';
import { makeUiStyles, tabularNums, uiText } from '../../theme';
import { Badge, ListRow, ListSection } from '../../ui';
import { placeLabel } from '../labels';
import type { HunterOnMap, ZoneOnlyHunter } from '../types';
import { HunterRing } from './HunterMarker';

export const OUT_NOW = 'Out now';
/** The spoken hint on a row that moves the map to its stand or hunter. */
export const SHOW_ON_MAP_HINT = 'Shows on the map';

/**
 * Everyone out, with their count: the freshness ring, their name, where and how well your radio
 * hears theirs (while it is heard: the ring and time already say when it went quiet), and how
 * long ago heard.
 */
export function OutNow({
  hunters,
  zoneOnly,
  now,
  onPress,
}: {
  hunters: readonly HunterOnMap[];
  zoneOnly: readonly ZoneOnlyHunter[];
  now: number;
  onPress: (hunter: HunterOnMap) => void;
}) {
  const count = hunters.length + zoneOnly.length;
  return (
    <View>
      <ListSection
        title={OUT_NOW}
        aside={<Badge size="count" variant="secondary" label={String(count)} />}
      />
      {count === 0 ? (
        <ListRow title="Nobody else is checked in" />
      ) : (
        hunters.map((hunter) => (
          <HunterRow key={hunter.id} hunter={hunter} now={now} onPress={onPress} />
        ))
      )}
      {zoneOnly.map((hunter) => (
        <ZoneOnlyRow key={hunter.id} hunter={hunter} now={now} />
      ))}
    </View>
  );
}

/** One hunter out: a tap shows them on the map. */
function HunterRow({
  hunter,
  now,
  onPress,
}: {
  hunter: HunterOnMap;
  now: number;
  onPress: (hunter: HunterOnMap) => void;
}) {
  const styles = useStyles();
  const heard = describeFreshness(hunter.heardAt, now);
  const signal = readSignal(hunter.signal, now);
  const words = signal.kind === 'heard' ? meshSignalWords(signal) : null;
  const where = placeLabel(hunter.place);
  return (
    <ListRow
      leading={<HunterRing hunter={hunter} now={now} />}
      title={hunter.displayName}
      detail={joinMeta([where, words?.short])}
      trailing={
        <Text style={[styles.time, heard.freshness !== 'fresh' && styles.late]}>{heard.short}</Text>
      }
      chevron
      accessibilityLabel={[hunter.displayName, where, words?.spoken, heard.spoken]
        .filter(Boolean)
        .join(', ')}
      accessibilityHint={SHOW_ON_MAP_HINT}
      onPress={() => onPress(hunter)}
    />
  );
}

/**
 * A hunter sharing zone only: their zone in words, with its own freshness (solid under 12 min,
 * dashed to 30, faded after). No dot to show, so the row is not a button.
 */
function ZoneOnlyRow({ hunter, now }: { hunter: ZoneOnlyHunter; now: number }) {
  const styles = useStyles();
  const heard = describeFreshness(hunter.heardAt, now, undefined, ZONE_FRESHNESS_THRESHOLDS_MS);
  const signal = readSignal(hunter.signal, now);
  const words = signal.kind === 'heard' ? meshSignalWords(signal) : null;
  return (
    <ListRow
      leading={<HunterRing hunter={hunter} now={now} thresholds={ZONE_FRESHNESS_THRESHOLDS_MS} />}
      title={hunter.displayName}
      detail={joinMeta([hunter.where, words?.short])}
      trailing={
        <Text style={[styles.time, heard.freshness !== 'fresh' && styles.late]}>{heard.short}</Text>
      }
      accessibilityLabel={[hunter.displayName, hunter.where, words?.spoken, heard.spoken]
        .filter(Boolean)
        .join(', ')}
    />
  );
}

const useStyles = makeUiStyles((ui) => ({
  time: { ...uiText('small'), ...tabularNums, color: ui.colors['muted-foreground'] },
  late: { color: ui.colors.warning },
}));
