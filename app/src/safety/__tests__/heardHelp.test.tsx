// Others' Ask for a Hand after the full-screen alert: the map's line opens the request, where the
// answer can be given or changed while they ask; the alert itself offers both answers.
import { AppMessageType, HelpAnswer } from '@huntclub/mesh';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import { DALE, HERE, NEAR, connectedSafetyRadio } from '../../test-utils/safetyRadioFakes';
import { alertStore } from '../alertStore';
import { HeardHelpBanner } from '../components/HeardHelpBanner';
import { HEARD_HELP_TITLE, HeardHelpSheet, REMOVE_REQUEST } from '../components/HeardHelpSheet';
import { IncomingAlert } from '../components/IncomingAlert';
import { SafetyRadioContext, type SafetyRadio } from '../SafetyRadio';
import { HELP_ANSWER_WORDS } from '../wording';

jest.mock('expo-router', () => ({ router: { navigate: jest.fn() } }));

const COMING = HELP_ANSWER_WORDS[HelpAnswer.Coming];
const CANT = HELP_ANSWER_WORDS[HelpAnswer.CantCome];

/** Dale asked for a hand; this phone heard it. */
function heard() {
  const setup = connectedSafetyRadio(alertStore);
  setup.client.hear({ type: AppMessageType.HelpRequest, id: 5, sender: DALE, time: 0, pin: NEAR });
  return setup;
}

const withRadio = (radio: SafetyRadio, ui: ReactElement) => (
  <SafetyRadioContext.Provider value={radio}>{ui}</SafetyRadioContext.Provider>
);

const replies = (sent: { type: AppMessageType; answer?: HelpAnswer }[]) =>
  sent.filter((m) => m.type === AppMessageType.HelpReply).map((m) => m.answer);

afterEach(() => alertStore.retain(() => false));

it('the full-screen alert answers and puts itself away, and says the answer can be changed', async () => {
  const { client, radio, stop } = heard();
  const [alert] = alertStore.getSnapshot();
  await render(withRadio(radio, <IncomingAlert alert={alert} me={HERE} />));
  expect(screen.getByText(/change your answer from the map/)).toBeTruthy();
  await fireEvent.press(screen.getByText(COMING.button));
  expect(replies(client.sentApp)).toEqual([HelpAnswer.Coming]);
  expect(alertStore.getSnapshot()[0]!.seen).toBe(true);
  stop();
});

it('the map line opens the request again, where the answer can be changed', async () => {
  const { client, radio, helpInbox, stop } = heard();
  helpInbox.answer(DALE, 5, HelpAnswer.Coming);
  const onOpen = jest.fn();
  await render(withRadio(radio, <HeardHelpBanner onOpen={onOpen} style={{}} />));
  await fireEvent.press(screen.getByText(`Dale is asking for a hand · ${COMING.mine}`));
  expect(onOpen).toHaveBeenCalled();

  const onShowOnMap = jest.fn();
  await render(
    withRadio(
      radio,
      <HeardHelpSheet visible me={HERE} onShowOnMap={onShowOnMap} onClose={jest.fn()} />,
    ),
  );
  expect(screen.getByText(HEARD_HELP_TITLE)).toBeTruthy();
  expect(screen.getByText(`Your answer: ${COMING.mine}`)).toBeTruthy();
  await fireEvent.press(screen.getByText(CANT.button));
  expect(replies(client.sentApp)).toEqual([HelpAnswer.Coming, HelpAnswer.CantCome]);
  expect(screen.getByText(`Your answer: ${CANT.mine}`)).toBeTruthy();

  await fireEvent.press(screen.getByText('Show on map'));
  expect(onShowOnMap).toHaveBeenCalledWith(NEAR);
  stop();
});

it('says when the asker stopped asking, until the hunter removes it', async () => {
  const { client, radio, helpInbox, stop } = heard();
  client.hear({ type: AppMessageType.HelpEnded, id: 6, sender: DALE, time: 0, ackedId: 5 });
  await render(
    withRadio(
      radio,
      <HeardHelpSheet visible me={HERE} onShowOnMap={jest.fn()} onClose={jest.fn()} />,
    ),
  );
  expect(screen.getByText('Dale stopped asking for a hand.')).toBeTruthy();
  expect(screen.queryByText(COMING.button)).toBeNull();
  await fireEvent.press(screen.getByText(REMOVE_REQUEST));
  expect(helpInbox.all).toEqual([]);
  stop();
});
