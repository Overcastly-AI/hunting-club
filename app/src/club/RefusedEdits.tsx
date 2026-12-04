import { View } from 'react-native';

import { makeUiStyles, spacing } from '../theme';
import { Alert, Button } from '../ui';
import { useClub } from './ClubProvider';
import { refusalNotice, REFUSAL_DISMISS } from './refusals';

/**
 * The club's queued map edits the club API refused (refusals.ts), each in the app's Alert: what
 * did not save, why, and that it was not kept, with OK to dismiss it. Shown on the Club tab and
 * in the club map editor until dismissed. Nothing when there are none.
 */
export function RefusedEdits({ clubId }: { clubId: string }) {
  const styles = useStyles();
  const { refusedEdits, dismissRefusedEdit } = useClub();
  const mine = refusedEdits.filter((edit) => edit.clubId === clubId);
  if (mine.length === 0) return null;
  return (
    <View style={styles.list}>
      {mine.map((edit) => {
        const notice = refusalNotice(edit);
        return (
          <Alert
            key={edit.key}
            variant="warning"
            title={notice.title}
            live
            action={
              <Button
                variant="outline"
                label={REFUSAL_DISMISS.label}
                spoken={REFUSAL_DISMISS.spoken(notice.title)}
                onPress={() => void dismissRefusedEdit(edit.key)}
              />
            }
          >
            {notice.body}
          </Alert>
        );
      })}
    </View>
  );
}

const useStyles = makeUiStyles(() => ({ list: { gap: spacing.sm } }));
