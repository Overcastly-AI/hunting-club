import type { HelpAnswer, LatLon } from '@huntclub/mesh';
import { router } from 'expo-router';
import { Text } from 'react-native';

import { makeUiStyles, uiText } from '../../theme';
import { Button } from '../../ui';
import { alertStore } from '../alertStore';
import type { IncomingAlert as Alert } from '../alerts';
import { useSafetyRadio } from '../hooks';
import { CHANGE_ANSWER_HINT, incomingAlertText, withNote } from '../wording';
import { AlertScreen } from './AlertScreen';
import { HelpAnswerButtons } from './HelpAnswerButtons';

type Props = {
  alert: Alert | undefined;
  me: LatLon | undefined;
  /** Where "Show on map" goes; the Map tab by default. The clubhouse board shows its own map. */
  onShowOnMap?: () => void;
  /** Offer "I’m coming" and "Can’t come". Off on the clubhouse board: nobody there is coming. */
  canReply?: boolean;
};

const goToMapTab = () => router.navigate('/');

/**
 * Another hunter asked for a hand or is overdue: who, where, and an answer ("I’m coming",
 * "Can’t come"). Answering or closing puts the alert away; the request stays open on the map,
 * where the answer can be changed.
 */
export function IncomingAlert({ alert, me, onShowOnMap = goToMapTab, canReply = true }: Props) {
  const radio = useSafetyRadio();
  const styles = useStyles();
  if (!alert) return null;
  const { title, detail } = incomingAlertText(alert, me);
  const close = () => alertStore.markSeen(alert.key);
  const showOnMap = () => {
    close();
    onShowOnMap();
  };
  const requestId = alert.requestId;
  const answerable = alert.kind === 'help' && canReply && radio && requestId !== undefined;
  const answer = (value: HelpAnswer) => {
    radio?.helpInbox.answer(alert.node, requestId!, value);
    close();
  };
  return (
    <AlertScreen
      visible
      announceKey={alert.key}
      title={title}
      detail={withNote(detail, alert.note)}
      onEscape={close}
    >
      {answerable ? (
        <>
          <HelpAnswerButtons answer={undefined} onAnswer={answer} name={alert.name} />
          <Text style={styles.hint}>{CHANGE_ANSWER_HINT}</Text>
        </>
      ) : null}
      <Button variant="outline" label="Show on map" onPress={showOnMap} />
      <Button variant="ghost" label="Close" onPress={close} />
    </AlertScreen>
  );
}

const useStyles = makeUiStyles((ui) => ({
  hint: { ...uiText('body'), color: ui.colors['muted-foreground'] },
}));
