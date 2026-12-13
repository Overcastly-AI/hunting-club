import { UI_BORDER_WIDTH } from '@huntclub/design';
import {
  SHOW_EXACT_LOCATION,
  ZONE_ONLY_CHECK_IN_NOTE,
  messageHunter,
  zoneTakenDetail,
  zoneTakenTitle,
} from '@huntclub/shared';
import { MessageSquare, Pentagon } from 'lucide-react-native';
import { Text, View } from 'react-native';

import { makeUiStyles, spacing, uiText } from '../theme';
import { Alert, Button, ListRow, Switch } from '../ui';
import type { TakenZone } from './occupancy';

/**
 * Under Zone only, above the slide: what the club sees ("which zone you're in, not your spot")
 * and the hunter's own Show my exact location (saved on this phone, works offline).
 */
export function ZoneOnlySharing({
  showExact,
  onShowExact,
}: {
  showExact: boolean;
  onShowExact?: (on: boolean) => void;
}) {
  const styles = useStyles();
  return (
    <View>
      {showExact ? null : <Text style={styles.note}>{ZONE_ONLY_CHECK_IN_NOTE}</Text>}
      {onShowExact ? (
        <ListRow
          title={SHOW_EXACT_LOCATION}
          action={
            <Switch
              checked={showExact}
              onCheckedChange={onShowExact}
              accessibilityLabel={SHOW_EXACT_LOCATION}
            />
          }
        />
      ) : null}
    </View>
  );
}

/**
 * Where Check In would put you is in an occupied zone (Zone only): refused, as a taken stand is,
 * with who is there and Message for each, to sort it out with them (a direct message).
 */
export function ZoneTaken({
  taken,
  onMessage,
}: {
  taken: TakenZone;
  onMessage?: (node: number) => void;
}) {
  const styles = useStyles();
  const names = taken.hunters.map((h) => h.name);
  return (
    <Alert
      icon={Pentagon}
      title={zoneTakenTitle(taken.name)}
      action={
        onMessage ? (
          <View style={styles.messages}>
            {taken.hunters.map((hunter) => (
              <Button
                key={hunter.node}
                variant="outline"
                icon={MessageSquare}
                label={messageHunter(hunter.name)}
                onPress={() => onMessage(hunter.node)}
              />
            ))}
          </View>
        ) : undefined
      }
    >
      {zoneTakenDetail(names)}
    </Alert>
  );
}

/** The overdue line, its clock time in ink. */
export function OverdueLine({ text, time }: { text: string; time: string | null }) {
  const styles = useStyles();
  const [before, after] = time ? text.split(time) : [text, undefined];
  return (
    <Text style={styles.note}>
      {before}
      {time ? <Text style={styles.noteTime}>{time}</Text> : null}
      {after ?? null}
    </Text>
  );
}

const useStyles = makeUiStyles((ui) => ({
  note: {
    ...uiText('body'),
    color: ui.colors['muted-foreground'],
    paddingTop: spacing.sm + spacing.xs / 2,
    borderTopWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors.border,
  },
  noteTime: { ...uiText('label'), color: ui.colors.foreground },
  messages: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
}));
