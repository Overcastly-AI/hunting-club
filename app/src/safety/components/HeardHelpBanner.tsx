import { answerOf } from '@huntclub/core';
import { UI_RING, joinMeta } from '@huntclub/design';
import { Hand } from 'lucide-react-native';
import { Pressable, Text, type StyleProp, type ViewStyle } from 'react-native';

import { makeUiStyles, sizes, spacing, uiText, useUiTheme } from '../../theme';
import { ControlIcon } from '../../ui/icon';
import { useHeardHelp, useSafetyRadio } from '../hooks';
import { heardHelpAlert, stillAsking } from '../SafetyRadio';
import { HELP_ANSWER_WORDS, heardHelpLine, stoppedAskingText } from '../wording';

/** The banner's spoken hint: what a tap does. */
export const HEARD_HELP_HINT = 'Opens the request, where you can answer or change your answer';

/**
 * Says on the map, under the pill, who is asking for a hand for as long as they are (and our own
 * answer, when there is one request), so the request can be opened again after its full-screen
 * alert is gone: a tap opens it (HeardHelpSheet), where the answer can be changed. A request the
 * asker ended stays until removed there. Gold ring and hand, never red.
 */
export function HeardHelpBanner({
  onOpen,
  style,
}: {
  onOpen: () => void;
  style: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();
  const ui = useUiTheme();
  const radio = useSafetyRadio();
  const heard = useHeardHelp();
  if (!radio || !heard.length) return null;
  const asking = heard.filter(stillAsking);
  const nameOf = (help: (typeof heard)[number]) => heardHelpAlert(radio, help).name;
  let line: string;
  if (asking.length) {
    const mine =
      asking.length === 1 ? answerOf(asking[0]!.responses, radio.client.myNodeNum) : undefined;
    line = joinMeta([
      heardHelpLine(asking.map(nameOf)),
      mine === undefined ? undefined : HELP_ANSWER_WORDS[mine].mine,
    ]);
  } else {
    line = stoppedAskingText(nameOf(heard.at(-1)!));
  }
  return (
    <Pressable
      testID="heard-help"
      accessibilityRole="button"
      accessibilityLabel={line}
      accessibilityHint={HEARD_HELP_HINT}
      onPress={onOpen}
      style={[styles.plate, style]}
    >
      <ControlIcon icon={Hand} size={ui.control.icon} color={ui.colors.warning} />
      <Text style={styles.words}>{line}</Text>
    </Pressable>
  );
}

const useStyles = makeUiStyles((ui) => ({
  plate: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: sizes.minTapTarget,
    paddingHorizontal: spacing.md,
    borderRadius: ui.radius.full,
    borderWidth: UI_RING.width,
    borderColor: ui.colors.warning,
    backgroundColor: ui.colors['warning-tint'],
  },
  words: { ...uiText('pill'), color: ui.colors.foreground, flexShrink: 1 },
}));
