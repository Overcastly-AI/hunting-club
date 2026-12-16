// Safety audit (2026-12-16): the Ask for a Hand sheet said "Sent once. It keeps trying…" while
// nothing had left the phone. Its progress follows the radio link, on iOS and Android alike.
import type { HelpState } from '@huntclub/core';
import { act, render, screen } from '@testing-library/react-native';

import { asPhoneInEachTest, PHONE_OSES } from '../../test-utils/platform';
import { safetyRadio } from '../../test-utils/safetyFixtures';
import { FakeHelp, FakeSafetyClient } from '../../test-utils/safetyRadioFakes';
import { AskForHandSheet } from '../components/AskForHandSheet';
import { SafetyRadioContext, type SafetyRadio } from '../SafetyRadio';
import { HELP_NEXT_WAITS_FOR_RADIO, HELP_WAITING_FOR_RADIO } from '../wording';

const KEEPS_TRYING = 'Sent once. It keeps trying until someone sees it.';
const WAITS = `Sent once. ${HELP_NEXT_WAITS_FOR_RADIO}`;

const asking = (attempts: number): HelpState => ({
  id: 7,
  status: 'sending',
  attempts,
  acknowledgedBy: [],
  responses: [],
  startedAt: 0,
});

/** The sheet over a radio whose link the test moves (`client.link`), with our request open. */
async function sheet(attempts: number) {
  const client = new FakeSafetyClient();
  const help = new FakeHelp();
  help.current = asking(attempts);
  const radio = { ...safetyRadio(), client, help } as unknown as SafetyRadio;
  await render(
    <SafetyRadioContext.Provider value={radio}>
      <AskForHandSheet visible onClose={() => undefined} />
    </SafetyRadioContext.Provider>,
  );
  return { client, help };
}

describe.each(PHONE_OSES)('Ask for a Hand sheet on %s: the radio link', (os) => {
  asPhoneInEachTest(os);

  it('sent once and the link drops: says the next try waits for the radio; back, it keeps trying', async () => {
    const { client } = await sheet(1);
    expect(screen.getByText(KEEPS_TRYING)).toBeTruthy();

    await act(async () => client.link('connecting'));
    expect(screen.getByText(WAITS)).toBeTruthy();
    expect(screen.queryByText(KEEPS_TRYING)).toBeNull();

    await act(async () => client.link('ready'));
    expect(screen.getByText(KEEPS_TRYING)).toBeTruthy();
  });

  it('nothing has left the phone yet: kept on the phone for the radio, linked or not, never "Sent"', async () => {
    const { client } = await sheet(0);
    expect(screen.getByText(HELP_WAITING_FOR_RADIO)).toBeTruthy();
    await act(async () => client.link('disconnected'));
    expect(screen.getByText(HELP_WAITING_FOR_RADIO)).toBeTruthy();
    expect(screen.queryByText(/^Sent/)).toBeNull();
  });

  it('the first copy leaves the phone: "Sent once"', async () => {
    const { help } = await sheet(0);
    await act(async () => help.set(asking(1)));
    expect(screen.getByText(KEEPS_TRYING)).toBeTruthy();
  });
});
