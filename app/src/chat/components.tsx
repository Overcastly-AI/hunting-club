import { mapPlanColors, sharedMark, UI_BORDER_WIDTH } from '@huntclub/design';
import { SharedShapeKind, type SharedShapeData } from '@huntclub/mesh';
import { TEXT_MAX_BYTES } from '@huntclub/mesh';
import { formatClockTime } from '@huntclub/shared';
import { Hand, Map as MapIcon, MapPin, Pentagon, RotateCcw, Send } from 'lucide-react-native';
import { Text, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

import { OptionButtons } from '../components/OptionButtons';
import { QUICK_REPLIES } from '../domain/quickReplies';
import { placeLabel } from '../map/labels';
import { unreadBadgeStyle, unreadBadgeText } from '../navigation/tabs';
import { makeUiStyles, spacing, tabularNums, uiText, useUiTheme } from '../theme';
import type { ChatItem, ShapeItem, TrackedItem } from './model';
import { previewPoints, shapeCopy, shapeSummary } from './shapes';
import { bubbleLabel, charactersLeft, deliveryFailed, deliveryText } from './wording';
import { Button, TextField } from '../ui';
import { ControlIcon } from '../ui/icon';

type Text_ = Extract<ChatItem, { kind: 'text' }>;
type System = Extract<ChatItem, { kind: 'system' }>;

/**
 * How far our message got, under its bubble: "Sending…", "Delivered", or why it failed in the
 * warning colour with Try again beside it.
 */
function DeliveryLine({ item, onRetry }: { item: TrackedItem; onRetry?: () => void }) {
  const styles = useStyles();
  const delivery = deliveryText(item);
  if (!delivery) return null;
  const failed = deliveryFailed(item);
  return (
    <View style={styles.deliveryRow}>
      <Text
        accessibilityLiveRegion={failed ? 'polite' : 'none'}
        style={[styles.delivery, failed && styles.problem]}
      >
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

/**
 * The bubble's small map: the shape on the plan's ground, as the Map tab draws it (solid pink
 * over the dark halo, an area washed, a pin a diamond). No tiles, so it is offline and light in
 * a long thread, the same on iOS and Android. A picture: the bubble reads out what it shows.
 */
export function ShapePreview({ shape }: { shape: SharedShapeData }) {
  const { width, height } = sharedMark.preview;
  const at = previewPoints(shape.points, sharedMark.preview);
  const path = at.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const area = shape.shape === SharedShapeKind.Area;
  const d = area ? `${path} Z` : path;
  const pin = at[0]!;
  const r = sharedMark.pin / 2;
  const ui = useUiTheme();
  return (
    <Svg width={width} height={height} testID="shape-preview" accessibilityElementsHidden>
      <Rect width={width} height={height} rx={ui.radius.md} fill={mapPlanColors.mapGround} />
      {shape.shape === SharedShapeKind.Pin ? (
        <Path
          d={`M${pin.x} ${pin.y - r} L${pin.x + r} ${pin.y} L${pin.x} ${pin.y + r} L${pin.x - r} ${pin.y} Z`}
          fill={sharedMark.color}
          stroke={sharedMark.halo.color}
          strokeWidth={sharedMark.pinEdge}
        />
      ) : (
        <>
          <Path
            d={d}
            fill={area ? sharedMark.color : 'none'}
            fillOpacity={sharedMark.fillOpacity}
            stroke={sharedMark.halo.color}
            strokeWidth={sharedMark.halo.width}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <Path
            d={d}
            fill="none"
            stroke={sharedMark.color}
            strokeWidth={sharedMark.width}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </>
      )}
    </Svg>
  );
}

/**
 * Check-ins, check-outs and shared harvests: one quiet line with a pin; from a hunter sharing
 * zone only, the zone's mark instead (no spot was sent, so no pin). Ask for a Hand stands out in
 * gold on its wash, never red, never worded like an emergency.
 */
export function SystemCard({ item }: { item: System }) {
  const styles = useStyles();
  const ui = useUiTheme();
  const time = formatClockTime(new Date(item.at));
  const help = item.event === 'help';
  return (
    <View
      accessible
      accessibilityLabel={`${item.text}, ${time}`}
      style={[styles.system, help && styles.help]}
    >
      <ControlIcon
        icon={help ? Hand : item.zoneOnly ? Pentagon : MapPin}
        size={ui.control.badgeIcon}
        color={ui.colors[help ? 'warning' : 'muted-foreground']}
      />
      <Text style={[styles.systemText, help && styles.helpText]}>
        {item.text}, {time}
      </Text>
    </View>
  );
}

/** The spec's quick replies, one tap to send, two to a row. */
export function QuickReplies({
  onSend,
  disabled,
}: {
  onSend: (text: string) => void;
  disabled: boolean;
}) {
  return (
    <OptionButtons
      grid
      options={Object.values(QUICK_REPLIES)}
      onPress={onSend}
      accessibilityLabelFor={(reply) => `Send: ${reply}`}
      disabled={disabled}
    />
  );
}

type ComposerProps = {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  disabled: boolean;
  /** "Message the club", "Message your party", "Message Dale". */
  placeholder: string;
  /** A direct message: its radio limit can be lower (TEXT_MAX_BYTES). */
  direct?: boolean;
};

/** The text field with its live "11 of 200" counter inside, and Send beside it. */
export function Composer({
  value,
  onChange,
  onSend,
  disabled,
  placeholder,
  direct = false,
}: ComposerProps) {
  const styles = useStyles();
  const counter = charactersLeft(value, direct);
  const nearLimit = counter.left <= 20;
  return (
    <View style={styles.composer}>
      <View style={styles.field}>
        <TextField
          label="Message"
          hideLabel
          placeholder={placeholder}
          value={value}
          onChangeText={onChange}
          multiline
          maxLength={TEXT_MAX_BYTES.group + 20}
          trailing={
            <Text
              accessibilityLiveRegion={nearLimit ? 'polite' : 'none'}
              style={[styles.counter, counter.over && styles.problem]}
            >
              {counter.text}
            </Text>
          }
        />
      </View>
      <Button
        variant="secondary"
        size="icon"
        icon={Send}
        label="Send"
        onPress={onSend}
        disabled={disabled || counter.over || !value.trim()}
      />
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
  system: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  help: {
    borderRadius: ui.radius.lg,
    backgroundColor: ui.colors['warning-tint'],
    paddingHorizontal: spacing[3],
    paddingVertical: spacing.sm,
  },
  systemText: { ...uiText('small'), color: ui.colors['muted-foreground'], flexShrink: 1 },
  helpText: { ...uiText('badge'), color: ui.colors.warning },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  field: { flex: 1 },
  counter: { ...uiText('small'), ...tabularNums, color: ui.colors['muted-foreground'] },
}));
