import { typedToConfirm } from '@huntclub/shared';
import { Globe, type LucideIcon } from 'lucide-react-native';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { makeUiStyles, spacing, uiText } from '../theme';
import { Alert, Button, Sheet, TextField } from '../ui';
import { clubCopy } from './copy';
import { openWebAdmin } from './webAdmin';

const copy = clubCopy.section;

/** What the confirm step says. */
export interface DangerSheetWords {
  title: string;
  /** What happens, one point each. */
  effects: readonly string[];
  /** The confirm button, as the row that opened it says. */
  action: string;
  busy: string;
  cancel: string;
}

/** What is typed to confirm, and how its field is labelled. */
export interface TypedConfirm {
  label: string;
  description?: string;
  expected: string;
  autoCapitalize: 'characters' | 'words';
}

/**
 * Why it can't be done yet, in place of the confirm step: what to sort out first, one line each
 * (a list under `intro`, when it has one), and whether that is on the web admin's Billing page (a
 * button opens it).
 */
export interface DangerSheetBlock {
  title: string;
  intro?: string;
  lines: readonly string[];
  note?: string;
  billing: boolean;
}

/** How the step went: done (the sheet closes), a block to show, or words to say (it stays open). */
export type DangerOutcome =
  | { status: 'done' }
  | { status: 'blocked'; block: DangerSheetBlock }
  | { status: 'problem'; words: string };

interface DangerSheetProps {
  visible: boolean;
  onClose: () => void;
  words: DangerSheetWords;
  icon: LucideIcon;
  typed?: TypedConfirm;
  /** Said before asking: it can't be done as things are (shown instead of the confirm step). */
  blocked?: DangerSheetBlock | null;
  run: () => Promise<DangerOutcome>;
  /** Done: the sheet has closed. */
  onDone?: () => void;
}

/**
 * The confirm sheet of a step that can't be undone (Delete account, Leave club, Delete club),
 * in the words the web admin's dialog uses too: what happens, one point each, then, where it
 * asks, the word or name typed to confirm (typedToConfirm). A refusal shows what to sort out first
 * and where; no signal or another failure is said in place, and the sheet stays open to try again.
 */
export function DangerSheet({ blocked = null, ...props }: DangerSheetProps) {
  const step = useDangerStep(props);
  const block = step.refused ?? blocked;
  if (block) return <BlockedSheet {...props} block={block} close={step.close} />;
  return <ConfirmSheet {...props} step={step} />;
}

/** The step's state: what is typed, whether it is under way, and a refusal or problem it left. */
function useDangerStep({ run, onClose, onDone }: DangerSheetProps) {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [refused, setBlock] = useState<DangerSheetBlock | null>(null);
  const close = () => {
    if (busy) return;
    setTyped('');
    setProblem(null);
    setBlock(null);
    onClose();
  };
  const go = async () => {
    setBusy(true);
    setProblem(null);
    const outcome = await run();
    setBusy(false);
    if (outcome.status === 'done') {
      close();
      onDone?.();
    } else if (outcome.status === 'blocked') setBlock(outcome.block);
    else setProblem(outcome.words);
  };
  return { typed, setTyped, busy, problem, refused, close, go };
}

type DangerStep = ReturnType<typeof useDangerStep>;

/** Why it can't be done yet, in place of the confirm step, with Billing where that is the fix. */
function BlockedSheet({
  visible,
  words,
  block,
  close,
}: DangerSheetProps & { block: DangerSheetBlock; close: () => void }) {
  const styles = useStyles();
  return (
    <Sheet
      visible={visible}
      title={block.title}
      {...(block.intro ? { description: block.intro } : {})}
      onClose={close}
      footer={
        <View style={styles.actions}>
          {block.billing ? (
            <Button
              variant="outline"
              icon={Globe}
              label={copy.openBilling}
              onPress={() => openWebAdmin('billing')}
            />
          ) : null}
          <Button variant="outline" label={words.cancel} onPress={close} />
        </View>
      }
    >
      <View style={styles.lines}>
        {block.lines.map((line) => (
          <Text key={line} style={styles.line}>
            {block.intro ? `• ${line}` : line}
          </Text>
        ))}
        {block.note ? <Text style={styles.muted}>{block.note}</Text> : null}
      </View>
    </Sheet>
  );
}

/** The confirm step: what happens, then, where it asks, the word or name typed to confirm. */
function ConfirmSheet({
  visible,
  words,
  icon,
  typed: confirm,
  step,
}: DangerSheetProps & { step: DangerStep }) {
  const styles = useStyles();
  const { typed, busy, close } = step;
  return (
    <Sheet
      visible={visible}
      title={words.title}
      onClose={close}
      footer={
        <View style={styles.actions}>
          <Button
            variant="destructive"
            icon={icon}
            label={busy ? words.busy : words.action}
            loading={busy}
            disabled={confirm ? !typedToConfirm(typed, confirm.expected) : false}
            onPress={() => void step.go()}
          />
          <Button variant="outline" label={words.cancel} disabled={busy} onPress={close} />
        </View>
      }
    >
      <View style={styles.lines}>
        {words.effects.map((effect) => (
          <Text key={effect} style={styles.line}>
            {`• ${effect}`}
          </Text>
        ))}
        {confirm ? <TypedField confirm={confirm} step={step} /> : null}
        {step.problem ? (
          <Alert variant="warning" live>
            {step.problem}
          </Alert>
        ) : null}
      </View>
    </Sheet>
  );
}

/** The word or name typed to confirm. */
function TypedField({ confirm, step }: { confirm: TypedConfirm; step: DangerStep }) {
  return (
    <TextField
      label={confirm.label}
      {...(confirm.description ? { description: confirm.description } : {})}
      value={step.typed}
      onChangeText={step.setTyped}
      autoCapitalize={confirm.autoCapitalize}
      autoCorrect={false}
      editable={!step.busy}
    />
  );
}

const useStyles = makeUiStyles((ui) => ({
  lines: { gap: spacing[2] },
  line: { ...uiText('body'), color: ui.colors.foreground },
  muted: { ...uiText('body'), color: ui.colors['muted-foreground'] },
  actions: { gap: spacing[2] },
}));
