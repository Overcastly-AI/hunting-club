import { RESET_CLUB_KEY, resetClubKeyWords, type ResetClubKeyAsk } from '@huntclub/shared';
import { KeyRound } from 'lucide-react-native';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { makeUiStyles, spacing, uiText } from '../theme';
import { Alert, Button, Sheet } from '../ui';
import { useClub, type ResetKeyOutcome } from './ClubProvider';

type ResetClubKeySheetProps = {
  clubId: string;
  /** Why it is asked: from the club's settings, or just after switching to Zone only. */
  ask: ResetClubKeyAsk;
  visible: boolean;
  onClose: () => void;
};

/**
 * Reset club key (docs/SPEC.md "Channels and onboarding"), for a signed-in admin: what it means
 * first, in the words the web admin uses too (resetClubKeyWords), then the
 * reset. Needs signal; a failure says so and the sheet stays open to try again. Afterwards the
 * club's QR codes are the new ones, and this phone's radio follows the new key.
 */
export function ResetClubKeySheet({
  clubId,
  ask,
  visible,
  onClose,
}: ResetClubKeySheetProps) {
  const { resetClubKey } = useClub();
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<ResetKeyOutcome | null>(null);
  const words = resetClubKeyWords(ask);
  const close = () => {
    if (busy) return;
    setOutcome(null);
    onClose();
  };
  const reset = async () => {
    setBusy(true);
    setOutcome(null);
    setOutcome(await resetClubKey(clubId));
    setBusy(false);
  };
  const done = outcome === 'reset';
  return (
    <Sheet
      visible={visible}
      title={words.title}
      {...(words.why ? { description: words.why } : {})}
      onClose={close}
      footer={
        done ? (
          <Button label={RESET_CLUB_KEY.closeDone} onPress={close} />
        ) : (
          <ResetActions words={words} busy={busy} onReset={() => void reset()} onCancel={close} />
        )
      }
    >
      {done ? (
        <Alert variant="success" live>
          {RESET_CLUB_KEY.done}
        </Alert>
      ) : (
        <ResetEffects effects={words.effects} failed={outcome === 'failed'} />
      )}
    </Sheet>
  );
}

/** Reset (destructive) and Cancel, until the key is reset. */
function ResetActions({
  words,
  busy,
  onReset,
  onCancel,
}: {
  words: ReturnType<typeof resetClubKeyWords>;
  busy: boolean;
  onReset: () => void;
  onCancel: () => void;
}) {
  const styles = useStyles();
  return (
    <View style={styles.actions}>
      <Button
        variant="destructive"
        icon={KeyRound}
        label={busy ? RESET_CLUB_KEY.busy : words.confirm}
        loading={busy}
        onPress={onReset}
      />
      <Button variant="outline" label={words.cancel} disabled={busy} onPress={onCancel} />
    </View>
  );
}

/** What a reset does, one line each, and a failed reset's warning under them. */
function ResetEffects({ effects, failed }: { effects: readonly string[]; failed: boolean }) {
  const styles = useStyles();
  return (
    <View style={styles.effects}>
      {effects.map((effect) => (
        <Text key={effect} style={styles.effect}>
          {`• ${effect}`}
        </Text>
      ))}
      {failed ? (
        <Alert variant="warning" live>
          {RESET_CLUB_KEY.failed}
        </Alert>
      ) : null}
    </View>
  );
}

const useStyles = makeUiStyles((ui) => ({
  effects: { gap: spacing[2] },
  effect: { ...uiText('body'), color: ui.colors.foreground },
  actions: { gap: spacing[2] },
}));
