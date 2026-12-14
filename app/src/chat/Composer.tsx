import { TEXT_MAX_BYTES } from '@huntclub/mesh';
import { Send } from 'lucide-react-native';
import { Text, View } from 'react-native';

import { useLiveRegion } from '../components/announce';
import { OptionButtons } from '../components/OptionButtons';
import { QUICK_REPLIES } from '../domain/quickReplies';
import { makeUiStyles, spacing, tabularNums, uiText } from '../theme';
import { Button, TextField } from '../ui';
import { charactersLeft } from './wording';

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
  const liveCounter = useLiveRegion(nearLimit ? counter.text : undefined);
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
            <Text {...liveCounter} style={[styles.counter, counter.over && styles.counterOver]}>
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
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  field: { flex: 1 },
  counter: { ...uiText('small'), ...tabularNums, color: ui.colors['muted-foreground'] },
  counterOver: { color: ui.colors.warning },
}));
