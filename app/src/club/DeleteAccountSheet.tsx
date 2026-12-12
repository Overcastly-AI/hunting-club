import {
  ACCOUNT_DELETION,
  deleteAccountConfirmed,
  soleAdminLine,
  type SoleAdminClub,
} from '@huntclub/shared';
import { Globe, UserRoundX } from 'lucide-react-native';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { makeUiStyles, spacing, uiText } from '../theme';
import { Alert, Button, Sheet, TextField } from '../ui';
import { useClub } from './ClubProvider';
import { clubCopy } from './copy';
import { openWebAdmin } from './webAdmin';

const copy = clubCopy.section;

/**
 * Delete account, for a signed-in hunter (the Club tab's Club account rows), in the words the web
 * admin uses too (ACCOUNT_DELETION): what it removes, then DELETE typed to confirm. Needs signal:
 * with none it says so and stays open. The only admin of a club that still needs one is refused
 * with that club's line and where to sort it out. Once deleted, the phone is signed out.
 */
export function DeleteAccountSheet({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const styles = useStyles();
  const { deleteAccount } = useClub();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [refused, setRefused] = useState<readonly SoleAdminClub[] | null>(null);
  const close = () => {
    if (busy) return;
    setTyped('');
    setProblem(null);
    setRefused(null);
    onClose();
  };
  const remove = async () => {
    setBusy(true);
    setProblem(null);
    const outcome = await deleteAccount();
    setBusy(false);
    if (outcome.status === 'deleted') close();
    else if (outcome.status === 'refused') setRefused(outcome.clubs);
    else
      setProblem(
        outcome.status === 'offline' ? ACCOUNT_DELETION.needsSignal : ACCOUNT_DELETION.failed,
      );
  };
  if (refused)
    return (
      <Sheet
        visible={visible}
        title={ACCOUNT_DELETION.refusedTitle}
        description={ACCOUNT_DELETION.refusedIntro}
        onClose={close}
        footer={
          <View style={styles.actions}>
            {refused.some((club) => club.livePlan) ? (
              <Button
                variant="outline"
                icon={Globe}
                label={copy.openBilling}
                onPress={() => openWebAdmin('billing')}
              />
            ) : null}
            <Button variant="outline" label={ACCOUNT_DELETION.cancel} onPress={close} />
          </View>
        }
      >
        <View style={styles.lines}>
          {refused.map((club) => (
            <Text key={club.id} style={styles.line}>
              {`• ${soleAdminLine(club, copy.deleteAccountPlaces)}`}
            </Text>
          ))}
          <Text style={styles.muted}>{ACCOUNT_DELETION.byEmail}</Text>
        </View>
      </Sheet>
    );
  return (
    <Sheet
      visible={visible}
      title={ACCOUNT_DELETION.title}
      onClose={close}
      footer={
        <View style={styles.actions}>
          <Button
            variant="destructive"
            icon={UserRoundX}
            label={busy ? ACCOUNT_DELETION.busy : ACCOUNT_DELETION.action}
            loading={busy}
            disabled={!deleteAccountConfirmed(typed)}
            onPress={() => void remove()}
          />
          <Button
            variant="outline"
            label={ACCOUNT_DELETION.cancel}
            disabled={busy}
            onPress={close}
          />
        </View>
      }
    >
      <View style={styles.lines}>
        {ACCOUNT_DELETION.effects.map((effect) => (
          <Text key={effect} style={styles.line}>
            {`• ${effect}`}
          </Text>
        ))}
        <TextField
          label={ACCOUNT_DELETION.typeLabel}
          description={ACCOUNT_DELETION.byEmail}
          value={typed}
          onChangeText={setTyped}
          autoCapitalize="characters"
          autoCorrect={false}
          editable={!busy}
        />
        {problem ? (
          <Alert variant="warning" live>
            {problem}
          </Alert>
        ) : null}
      </View>
    </Sheet>
  );
}

const useStyles = makeUiStyles((ui) => ({
  lines: { gap: spacing[2] },
  line: { ...uiText('body'), color: ui.colors.foreground },
  muted: { ...uiText('body'), color: ui.colors['muted-foreground'] },
  actions: { gap: spacing[2] },
}));
