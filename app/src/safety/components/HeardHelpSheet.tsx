import { answerOf, type HeardHelp } from '@huntclub/core';
import { joinMeta } from '@huntclub/design';
import type { HelpAnswer, LatLon } from '@huntclub/mesh';
import { describeAge } from '@huntclub/shared';
import { useLatest } from '@huntclub/shared/useLatest';
import { Fragment, useEffect, type ReactNode } from 'react';
import { Text, View } from 'react-native';

import { useNow } from '../../hooks/useNow';
import { makeUiStyles, spacing, uiText } from '../../theme';
import { Button, Separator, Sheet } from '../../ui';
import { useHeardHelp, useSafetyRadio } from '../hooks';
import {
  heardHelpAlert,
  hunterName,
  onStoppedAsking,
  stillAsking,
  type SafetyRadio,
} from '../SafetyRadio';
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
  const close = useLatest(onClose);
  useEffect(() => {
    if (!radio || !visible) return undefined;
    return onStoppedAsking(radio.helpInbox, (_help, how, all) => {
      if (how === 'ended' && !all.some(stillAsking)) close.current();
    });
  }, [radio, visible, close]);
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
  const myNode = radio.client.myNodeNum;
  const mine = answerOf(help.responses, myNode);
  const others = answersText(help.responses, (node: number) => hunterName(radio, node), myNode);
  const remove = (
    <RemoveRequest
      name={alert.name}
      onPress={() => radio.helpInbox.dismiss(help.sender, help.id)}
    />
  );

  if (help.endedAt !== undefined) {
    return <StoppedAsking name={alert.name} others={others} remove={remove} />;
  }

  const pin = alert.pin;
  return (
    <View style={styles.entry}>
      <AskingSummary alert={alert} help={help} me={me} now={now} />
      {others ? <Text style={styles.body}>{others}</Text> : null}
      <YourAnswer
        mine={mine}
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

/** Who is asking, where and since when, with their note, and how old their pin is. */
function AskingSummary({
  alert,
  help,
  me,
  now,
}: {
  alert: ReturnType<typeof heardHelpAlert>;
  help: HeardHelp;
  me: LatLon | undefined;
  now: number;
}) {
  const styles = useStyles();
  const { title, detail } = incomingAlertText({ ...alert, seen: true }, me);
  const asked = describeAge(now - help.heardAt);
  const pinAge =
    alert.pin && help.pinAt !== undefined ? helpPinAgeText(help.pinAt, now) : undefined;
  return (
    <>
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      <Text style={styles.body}>{withNote(joinMeta([detail, asked.short]), alert.note)}</Text>
      {pinAge ? (
        <Text style={styles.label} accessibilityLabel={pinAge.spoken}>
          {pinAge.short}
        </Text>
      ) : null}
    </>
  );
}

/** Remove: takes the request off this phone's list. */
function RemoveRequest({ name, onPress }: { name: string; onPress: () => void }) {
  return (
    <Button
      variant="ghost"
      label={REMOVE_REQUEST}
      spoken={`${REMOVE_REQUEST} ${name}’s request`}
      onPress={onPress}
    />
  );
}

/** Our own answer to the request, which can be changed while they are asking. */
function YourAnswer({
  mine,
  name,
  onAnswer,
}: {
  mine: HelpAnswer | undefined;
  name: string;
  onAnswer: (answer: HelpAnswer) => void;
}) {
  const styles = useStyles();
  return (
    <>
      <Text style={styles.label}>
        {mine === undefined ? YOUR_ANSWER : `${YOUR_ANSWER}: ${HELP_ANSWER_WORDS[mine].mine}`}
      </Text>
      <HelpAnswerButtons answer={mine} name={name} onAnswer={onAnswer} />
    </>
  );
}

/** A request the asker ended: said so, with everyone's answers, until the hunter removes it. */
function StoppedAsking({
  name,
  others,
  remove,
}: {
  name: string;
  others: string | null;
  remove: ReactNode;
}) {
  const styles = useStyles();
  return (
    <View style={styles.entry}>
      <Text accessibilityRole="header" style={styles.ended}>
        {stoppedAskingText(name)}
      </Text>
      {others ? <Text style={styles.body}>{others}</Text> : null}
      <View style={styles.actions}>{remove}</View>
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
