import { UI_BORDER_WIDTH } from '@huntclub/design';
import { formatClockTime } from '@huntclub/shared';
import { Map as MapIcon, RotateCcw } from 'lucide-react-native';
import { Text, View } from 'react-native';

import { useLiveRegion } from '../components/announce';
import { placeLabel } from '../map/labels';
import { unreadBadgeStyle, unreadBadgeText } from '../navigation/tabs';
import { makeUiStyles, spacing, tabularNums, uiText } from '../theme';
import type { ChatItem, ShapeItem, TrackedItem } from './model';
import { shapeCopy, shapeSummary } from './shapes';
import { bubbleLabel, deliveryFailed, deliveryText } from './wording';
import { Button } from '../ui';
import { ShapePreview } from './ShapePreview';

type Text_ = Extract<ChatItem, { kind: 'text' }>;

/**
 * How far our message got, under its bubble: "Sending…", "Delivered", or why it failed in the
 * warning colour with Try again beside it.
 */
function DeliveryLine({ item, onRetry }: { item: TrackedItem; onRetry?: () => void }) {
  const styles = useStyles();
  const delivery = deliveryText(item);
  const failed = deliveryFailed(item);
  // Only a failure is read out: "Sending…" and "Delivered" under every message would be noise.
  const live = useLiveRegion(failed ? (delivery ?? undefined) : undefined);
  if (!delivery) return null;
  return (
    <View style={styles.deliveryRow}>
      <Text {...live} style={[styles.delivery, failed && styles.problem]}>
        {delivery}
      </Text>
      {failed && onRetry ? (
        <Button
          variant="outline"
          size="sm"
          icon={RotateCcw}
          label="Try again"
          spoken="Try sending it again"
          onPress={onRetry}
        />
      ) : null}
    </View>
  );
}

/**
 * A conversation's unread count beside its name (a Chat segment, a person, a pick): the tab
 * bar's badge look. Decoration for screen readers: the control it sits in says "2 unread".
 */
export function UnreadCount({ count }: { count: number }) {
  const styles = useStyles();
  if (count <= 0) return null;
  return (
    <Text
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.unread}
    >
      {unreadBadgeText(count)}
    </Text>
  );
}

/**
 * A message: who, where they are and the time (13, muted), then the text (16/24). Yours sits on
 * the right on `--muted`; how far it got is under it, with Try again when it failed.
 */
export function MessageBubble({ item, onRetry }: { item: Text_; onRetry?: () => void }) {
  const styles = useStyles();
  const time = formatClockTime(new Date(item.at));
  return (
    <View style={styles.message}>
      {/* The plate reads as one: Try again under it stays its own control. */}
      <View
        accessible
        accessibilityLabel={bubbleLabel(item, time)}
        style={[styles.plate, item.mine ? styles.mine : styles.theirs]}
      >
        <View style={styles.meta}>
          <Text style={styles.who}>{item.mine ? 'You' : item.fromName}</Text>
          {item.place ? <Text style={styles.metaText}>{placeLabel(item.place)}</Text> : null}
          <Text style={styles.metaText}>{time}</Text>
        </View>
        <Text style={styles.body}>{item.text}</Text>
      </View>
      <DeliveryLine item={item} {...(onRetry ? { onRetry } : {})} />
    </View>
  );
}

/**
 * A pin, line or area shared in this direct message: who and when, a small map of it in the
 * shared colour, its label and what it is, then Show on map (the conversation's shapes as a
 * temporary overlay on the Map tab). Yours sits on the right with how far it got, as a text does.
 */
export function ShapeBubble({
  item,
  onShow,
  onRetry,
}: {
  item: ShapeItem;
  onShow: () => void;
  onRetry?: () => void;
}) {
  const styles = useStyles();
  const time = formatClockTime(new Date(item.at));
  const delivery = deliveryText(item);
  const summary = shapeSummary(item.shape);
  const who = item.mine ? 'You' : item.fromName;
  const label = item.shape.label;
  return (
    <View style={styles.message} testID="shape-bubble">
      <View
        style={[styles.plate, styles.shapePlate, item.mine ? styles.mine : styles.theirs]}
        accessible
        accessibilityLabel={[`${who}, ${time}`, label, summary, delivery]
          .filter(Boolean)
          .join('. ')}
      >
        <View style={styles.meta}>
          <Text style={styles.who}>{who}</Text>
          <Text style={styles.metaText}>{time}</Text>
        </View>
        <ShapePreview shape={item.shape} />
        {label ? <Text style={styles.body}>{label}</Text> : null}
        <Text style={styles.metaText}>{summary}</Text>
      </View>
      <View style={[styles.shapeActions, item.mine ? styles.end : styles.start]}>
        <Button
          variant="outline"
          size="sm"
          icon={MapIcon}
          label={shapeCopy.showOnMap}
          spoken={`${shapeCopy.showOnMap}: ${label ?? summary}`}
          onPress={onShow}
        />
      </View>
      <DeliveryLine item={item} {...(onRetry ? { onRetry } : {})} />
    </View>
  );
}

const useStyles = makeUiStyles((ui) => ({
  unread: {
    ...unreadBadgeStyle(ui),
    ...tabularNums,
    minWidth: ui.control.count,
    paddingHorizontal: spacing.xs + spacing.xs / 2,
    borderRadius: ui.control.count / 2,
    overflow: 'hidden',
    textAlign: 'center',
  },
  message: { gap: spacing.xs },
  plate: {
    maxWidth: '86%',
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    gap: spacing.xs / 2,
    borderRadius: ui.radius.xl,
  },
  // Theirs: `--card` with a hairline, the tail corner toward the left; yours: `--muted`, the
  // tail toward the right. No orange edge: orange stays for the main action and you on the map.
  theirs: {
    alignSelf: 'flex-start',
    backgroundColor: ui.colors.card,
    borderWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors.border,
    borderTopLeftRadius: ui.radius.sm,
  },
  shapePlate: { gap: spacing.xs },
  shapeActions: { flexDirection: 'row' },
  start: { alignSelf: 'flex-start' },
  end: { alignSelf: 'flex-end' },
  mine: {
    alignSelf: 'flex-end',
    backgroundColor: ui.colors.muted,
    borderTopRightRadius: ui.radius.sm,
  },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: spacing.sm },
  who: { ...uiText('sectionHead'), color: ui.colors['muted-foreground'] },
  metaText: { ...uiText('small'), ...tabularNums, color: ui.colors['muted-foreground'] },
  body: { ...uiText('body'), color: ui.colors.foreground },
  deliveryRow: {
    alignSelf: 'flex-end',
    alignItems: 'flex-end',
    gap: spacing.xs,
    maxWidth: '86%',
  },
  delivery: { ...uiText('small'), color: ui.colors['muted-foreground'], textAlign: 'right' },
  problem: { color: ui.colors.warning },
}));
