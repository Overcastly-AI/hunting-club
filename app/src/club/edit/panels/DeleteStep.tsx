import { DELETE_CONFIRM } from '@huntclub/shared';
import { Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { useLiveRegion } from '../../../components/announce';
import { makeUiStyles, spacing } from '../../../theme';
import { Button } from '../../../ui';
import { ProblemText } from '../ShapeTools';

/**
 * A saved stand's or zone's Delete: Delete stand (or zone), then a confirm step that names what
 * goes, Delete it or Keep it (DELETE_CONFIRM, the web's DeleteConfirm words).
 */
export function DeleteStep(props: {
  noun: string;
  name: string;
  busy: boolean;
  onDelete: () => void;
  /** Opens at the confirm step (a stand's menu's Delete). */
  confirming?: boolean;
}) {
  const styles = useStyles();
  const [confirming, setConfirming] = useState(props.confirming ?? false);
  const label = DELETE_CONFIRM.action(props.noun);
  const disabled = props.busy ? { disabled: true } : {};
  const question = DELETE_CONFIRM.question(props.noun, props.name);
  // The question is read out when it appears, on iOS as on Android.
  const live = useLiveRegion(confirming ? question : undefined);
  if (!confirming)
    return (
      <View style={styles.confirmActions}>
        {/* Filled destructive is for the confirm step only (redesign spec 1.2). */}
        <Button
          variant="outline"
          icon={Trash2}
          label={label}
          onPress={() => setConfirming(true)}
          {...disabled}
        />
      </View>
    );
  return (
    <View style={styles.confirm} accessibilityRole="alert" {...live}>
      <ProblemText text={question} />
      <View style={styles.confirmActions}>
        <Button
          variant="destructive"
          icon={Trash2}
          label={label}
          onPress={props.onDelete}
          {...disabled}
        />
        <Button
          variant="outline"
          label={DELETE_CONFIRM.keep}
          onPress={() => setConfirming(false)}
          {...disabled}
        />
      </View>
    </View>
  );
}

const useStyles = makeUiStyles(() => ({
  confirm: { gap: spacing.sm },
  confirmActions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
}));
