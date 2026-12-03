import { UI_BORDER_WIDTH } from '@huntclub/design';
import { MAX_TEXT_CHARS } from '@huntclub/mesh';
import { formatClockTime } from '@huntclub/shared';
import { Hand, MapPin, Send } from 'lucide-react-native';
import { Text, View } from 'react-native';

import { OptionButtons } from '../components/OptionButtons';
import { QUICK_REPLIES } from '../domain/quickReplies';
import { placeLabel } from '../map/labels';
import { makeUiStyles, spacing, tabularNums, uiText, useUiTheme } from '../theme';
import type { ChatItem } from './model';
import { bubbleLabel, charactersLeft, deliveryText } from './wording';
import { Button, TextField } from '../ui';
import { ControlIcon } from '../ui/icon';

type Text_ = Extract<ChatItem, { kind: 'text' }>;
type System = Extract<ChatItem, { kind: 'system' }>;

/**
 * A message: who, where they are and the time (13, muted), then the text (16/24). Yours sits on
 * the right on `--muted`; how far it got is under it.
 */
export function MessageBubble({ item }: { item: Text_ }) {
  const styles = useStyles();
  const time = formatClockTime(new Date(item.at));
  const delivery = deliveryText(item);
  return (
    <View accessible accessibilityLabel={bubbleLabel(item, time)} style={styles.message}>
      <View style={[styles.plate, item.mine ? styles.mine : styles.theirs]}>
        <View style={styles.meta}>
          <Text style={styles.who}>{item.mine ? 'You' : item.fromName}</Text>
          {item.place ? <Text style={styles.metaText}>{placeLabel(item.place)}</Text> : null}
          <Text style={styles.metaText}>{time}</Text>
        </View>
        <Text style={styles.body}>{item.text}</Text>
      </View>
      {delivery ? (
        <Text style={[styles.delivery, item.sendState === 'failed' && styles.problem]}>
          {delivery}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * Check-ins, check-outs and shared harvests: one quiet line with a pin. Ask for a Hand stands
 * out in gold on its wash, never red, never worded like an emergency.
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
        icon={help ? Hand : MapPin}
        size={ui.control.badgeIcon}
        color={ui.colors[help ? 'warning' : 'muted-foreground']!}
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
};

/** The text field with its live "11 of 200" counter inside, and Send beside it. */
export function Composer({ value, onChange, onSend, disabled, placeholder }: ComposerProps) {
  const styles = useStyles();
  const counter = charactersLeft(value);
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
          maxLength={MAX_TEXT_CHARS + 20}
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
  mine: {
    alignSelf: 'flex-end',
    backgroundColor: ui.colors.muted,
    borderTopRightRadius: ui.radius.sm,
  },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: spacing.sm },
  who: { ...uiText('sectionHead'), color: ui.colors['muted-foreground'] },
  metaText: { ...uiText('small'), ...tabularNums, color: ui.colors['muted-foreground'] },
  body: { ...uiText('body'), color: ui.colors.foreground },
  delivery: { ...uiText('small'), color: ui.colors['muted-foreground'], alignSelf: 'flex-end' },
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
