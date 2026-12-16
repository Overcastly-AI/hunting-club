import { PARTY_MEMBER_GONE_MS, type PartyService } from '@huntclub/core';
import { HOUR_MS } from '@huntclub/shared';
import { UserMinus } from 'lucide-react-native';
import { useState } from 'react';
import { Text } from 'react-native';

import { makeUiStyles, uiText } from '../theme';
import { Alert, Button, ListGroupBody, Sheet } from '../ui';
import { partyCopy } from './copy';

const copy = partyCopy.section;
/** How long a member's radio is quiet before it has gone, in the words' whole hours. */
const GONE_HOURS = Math.round(PARTY_MEMBER_GONE_MS / HOUR_MS);

/**
 * Under a member whose radio has gone quiet (PartyMemberView.isCurrent false): that they no longer
 * count, and Remove from party, asked once more in a sheet. Calm: nothing is wrong, the list is
 * only tidied (PartyService.remove). On the radio and the phone alone, as all of the party.
 */
export function RemoveMember({
  service,
  node,
  name,
}: {
  service: PartyService;
  node: number;
  name: string;
}) {
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  const { removing, failed, remove } = useRemove(service, node, () => setOpen(false));

  return (
    <ListGroupBody>
      <Text style={styles.body}>{copy.gone(GONE_HOURS)}</Text>
      <Button
        variant="outline"
        icon={UserMinus}
        label={copy.remove}
        spoken={copy.removeLabel(name)}
        onPress={() => setOpen(true)}
      />
      <Sheet visible={open} title={copy.removeTitle(name)} onClose={() => setOpen(false)}>
        <Text style={styles.body}>{copy.removeBody(name)}</Text>
        {failed ? (
          <Alert variant="warning" live>
            {copy.removeFailed}
          </Alert>
        ) : null}
        <Button
          variant="outline"
          icon={UserMinus}
          label={copy.remove}
          spoken={copy.removeLabel(name)}
          loading={removing}
          onPress={() => void remove()}
        />
      </Sheet>
    </ListGroupBody>
  );
}

/** Removes the member; says in the sheet when it could not, and closes it when it did. */
function useRemove(service: PartyService, node: number, onRemoved: () => void) {
  const [removing, setRemoving] = useState(false);
  const [failed, setFailed] = useState(false);
  const remove = async () => {
    setRemoving(true);
    setFailed(false);
    try {
      await service.remove(node);
      onRemoved();
    } catch {
      // Heard again meanwhile (counted again), or the phone could not save it: said in the sheet.
      setFailed(true);
    } finally {
      setRemoving(false);
    }
  };
  return { removing, failed, remove };
}

const useStyles = makeUiStyles((ui) => ({
  body: { ...uiText('body'), color: ui.colors['muted-foreground'] },
}));
