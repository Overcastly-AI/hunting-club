import { UI_BORDER_WIDTH } from '@huntclub/design';
import { CircleCheck, Link, MapPinCheck, Power, type LucideIcon } from 'lucide-react-native';
import { Text, View } from 'react-native';

import { ICON_SIZE, makeUiStyles, spacing, uiText, useUiTheme } from '../../theme';
import { Card } from '../../ui';
import { ControlIcon } from '../../ui/icon';
import { radioCopy } from '../copy';

const copy = radioCopy.setupSteps;

/** Each step's icon, in the steps' order: none of them radio waves or an antenna. */
export const STEP_ICONS: readonly LucideIcon[] = [Power, Link, MapPinCheck];

/** How far setup has got: the step to do now (0 to 2), or every step done (3). */
type SetupStage = 0 | 1 | 2 | 3;

/**
 * The step to do now on Pair your radio: power on until a scan hears a radio (one heard is one
 * on), then tap to pair, then ready on the map once the paired radio's link is ready.
 */
export function setupStage({
  linked,
  ready,
  anyFound,
}: {
  linked: boolean;
  ready: boolean;
  anyFound: boolean;
}): SetupStage {
  if (linked) return ready ? 3 : 2;
  return anyFound ? 1 : 0;
}

/**
 * The radio's three setup steps (Design, 2026-12-17): Power on radio, Tap to pair, Ready on map.
 * One card, its steps divided by hairlines, each with its icon, title and line, and its state as
 * a word (Done or Now) beside a tick or the step's number: never colour alone. A real sequence,
 * so numbered.
 */
export function PairSetupSteps({ stage }: { stage: SetupStage }) {
  const styles = useStyles();
  return (
    <Card style={styles.card}>
      <View accessibilityRole="list" accessibilityLabel={copy.title}>
        {copy.steps.map((step, index) => (
          <SetupStep
            key={step.title}
            index={index}
            title={step.title}
            detail={step.detail}
            state={index < stage ? 'done' : index === stage ? 'now' : 'later'}
          />
        ))}
      </View>
    </Card>
  );
}

type StepState = 'done' | 'now' | 'later';

function SetupStep({
  index,
  title,
  detail,
  state,
}: {
  index: number;
  title: string;
  detail: string;
  state: StepState;
}) {
  const styles = useStyles();
  const ui = useUiTheme();
  const word = state === 'done' ? copy.done : state === 'now' ? copy.now : null;
  const icon = state === 'done' ? CircleCheck : STEP_ICONS[index]!;
  const ink = state === 'done' ? 'success' : state === 'now' ? 'foreground' : 'muted-foreground';
  return (
    <View
      accessible
      accessibilityLabel={copy.spoken(index + 1, copy.steps.length, title, word)}
      testID={`setup-step-${index}`}
      style={[styles.step, index > 0 && styles.divided]}
    >
      <View style={[styles.tile, state === 'done' && styles.doneTile]}>
        <ControlIcon icon={icon} size={ICON_SIZE.md} color={ui.colors[ink]} />
      </View>
      <View style={styles.words}>
        <Text style={[styles.title, state === 'later' && styles.later]}>{title}</Text>
        <Text style={styles.detail}>{detail}</Text>
      </View>
      <Text style={[styles.state, state === 'done' && styles.doneWord]}>
        {word ?? String(index + 1)}
      </Text>
    </View>
  );
}

const useStyles = makeUiStyles((ui) => ({
  // The steps carry their own padding: the hairlines run the card's width.
  card: { paddingVertical: 0, gap: 0 },
  step: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    minHeight: ui.control.listRow,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
  },
  divided: { borderTopWidth: UI_BORDER_WIDTH, borderTopColor: ui.colors.border },
  tile: {
    width: ui.control.avatar + spacing[2],
    height: ui.control.avatar + spacing[2],
    borderRadius: ui.radius.md,
    backgroundColor: ui.colors.muted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneTile: { backgroundColor: ui.colors['success-tint'] },
  words: { flex: 1, gap: spacing[1] / 2 },
  title: { ...uiText('title'), color: ui.colors.foreground },
  later: { color: ui.colors['muted-foreground'] },
  detail: { ...uiText('small'), color: ui.colors['muted-foreground'] },
  state: { ...uiText('small'), color: ui.colors['muted-foreground'] },
  doneWord: { color: ui.colors.success },
}));
