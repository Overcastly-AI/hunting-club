import { answerOf, type HeardHelp } from '@huntclub/core';
import { joinMeta } from '@huntclub/design';
import type { LatLon } from '@huntclub/mesh';
import { describeAge } from '@huntclub/shared';
import { Fragment, useEffect, useRef } from 'react';
import { Text, View } from 'react-native';

import { useNow } from '../../hooks/useNow';
import { memberIdentity } from '../../map/meshMapData';
import { makeUiStyles, spacing, uiText } from '../../theme';
import { Button, Separator, Sheet } from '../../ui';
import { useHeardHelp, useSafetyRadio } from '../hooks';
import { heardHelpAlert, onStoppedAsking, stillAsking, type SafetyRadio } from '../SafetyRadio';
import {
  HELP_ANSWER_WORDS,
  answersText,
  helpPinAgeText,
  incomingAlertText,
  stoppedAskingText,
  withNote,
} from '../wording';
import { HelpAnswerButtons } from './HelpAnswerButtons';

/** The sheet's title: everyone asking for a hand that this phone heard. */
export const HEARD_HELP_TITLE = 'Asking for a hand';
export const YOUR_ANSWER = 'Your answer';
/** Takes a request off this phone's list (it is not brought back). */
export const REMOVE_REQUEST = 'Remove';

type Props = {
  visible: boolean;
  onClose: () => void;
  /** Our position, for how far and which way. */
  me: LatLon | undefined;
  /** Moves the map to where they are. */
  onShowOnMap: (pin: LatLon) => void;
};

/**
 * Others' Ask for a Hand still open on this phone, after the full-screen alert is gone: who,
 * where, what everyone answered, and our own answer, which can be changed while they are asking
 * (the latest wins on every phone). One the asker ended says so until the hunter removes it.
 * Gold words, no red: help from your party, never an emergency call. When the asker ends a request
 * and nobody else is still asking, it closes by itself (the map's line still says they stopped,
 * and opens it again to remove it).
 */
export function HeardHelpSheet({ visible, onClose, me, onShowOnMap }: Props) {
  const radio = useSafetyRadio();
  const heard = useHeardHelp();
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);
  useEffect(() => {
    if (!radio || !visible) return undefined;
    return onStoppedAsking(radio.helpInbox, (_help, how, all) => {
      if (how === 'ended' && !all.some(stillAsking)) close.current();
    });
  }, [radio, visible]);
  return (
    <Sheet visible={visible} title={HEARD_HELP_TITLE} onClose={onClose}>
      {radio
        ? heard.map((help, i) => (
            <Fragment key={`${help.sender}:${help.id}`}>
              {i > 0 ? <Separator /> : null}
              <HeardHelpEntry
                radio={radio}
                help={help}
                me={me}
                onShowOnMap={(pin) => {
                  onClose();
                  onShowOnMap(pin);
                }}
              />
            </Fragment>
          ))
        : null}
    </Sheet>
  );
}

function HeardHelpEntry({
  radio,
  help,
  me,
  onShowOnMap,
}: {
  radio: SafetyRadio;
  help: HeardHelp;
  me: LatLon | undefined;
  onShowOnMap: (pin: LatLon) => void;
}) {
  const styles = useStyles();
  const now = useNow();
  const alert = heardHelpAlert(radio, help);
  const nameOf = (node: number) =>
    memberIdentity(radio.client.nodes.get(node), node, radio.names ?? {}).displayName;
  const myNode = radio.client.myNodeNum;
  const mine = answerOf(help.responses, myNode);
  const others = answersText(help.responses, nameOf, myNode);
  const remove = (
    <Button
      variant="ghost"
      label={REMOVE_REQUEST}
      spoken={`${REMOVE_REQUEST} ${alert.name}’s request`}
      onPress={() => radio.helpInbox.dismiss(help.sender, help.id)}
    />
  );

  if (help.endedAt !== undefined) {
    return (
      <View style={styles.entry}>
        <Text accessibilityRole="header" style={styles.ended}>
          {stoppedAskingText(alert.name)}
        </Text>
        {others ? <Text style={styles.body}>{others}</Text> : null}
        <View style={styles.actions}>{remove}</View>
      </View>
    );
  }

  const { title, detail } = incomingAlertText({ ...alert, seen: true }, me);
  const asked = describeAge(now - help.heardAt);
  const pin = alert.pin;
  const pinAge = pin && help.pinAt !== undefined ? helpPinAgeText(help.pinAt, now) : undefined;
  return (
    <View style={styles.entry}>
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      <Text style={styles.body}>{withNote(joinMeta([detail, asked.short]), alert.note)}</Text>
      {pinAge ? (
        <Text style={styles.label} accessibilityLabel={pinAge.spoken}>
          {pinAge.short}
        </Text>
      ) : null}
      {others ? <Text style={styles.body}>{others}</Text> : null}
      <Text style={styles.label}>
        {mine === undefined ? YOUR_ANSWER : `${YOUR_ANSWER}: ${HELP_ANSWER_WORDS[mine].mine}`}
      </Text>
      <HelpAnswerButtons
        answer={mine}
        name={alert.name}
        onAnswer={(answer) => radio.helpInbox.answer(help.sender, help.id, answer)}
      />
      <View style={styles.actions}>
        {pin ? (
          <Button variant="outline" label="Show on map" onPress={() => onShowOnMap(pin)} />
        ) : null}
        {remove}
      </View>
    </View>
  );
}

const useStyles = makeUiStyles((ui) => ({
  entry: { gap: spacing.sm, paddingVertical: spacing.md },
  title: { ...uiText('title'), color: ui.colors.warning },
  ended: { ...uiText('title'), color: ui.colors.foreground },
  body: { ...uiText('body'), color: ui.colors.foreground },
  label: { ...uiText('body'), color: ui.colors['muted-foreground'] },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
}));
