// Characterization tests (docs/QUALITY_BAR.md section 8) for the screens on the Ask for a Hand and
// overdue paths, ahead of splitting the radio files they read: the Ask for a Hand sheet, "Still
// out?" and another hunter's alert. A change here is a change of behaviour.
import type { HelpState, SelfPromptEvent } from '@huntclub/core';
import { helpSharesExactNotice } from '@huntclub/shared';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { ReactNode } from 'react';

import { CheckInRadioContext, type CheckInRadio } from '../../checkin/CheckInRadio';
import { SLIDE_TO_CHECK_OUT } from '../../checkin/CheckOutSheet';
import { radioCopy } from '../../radio/copy';
import { heardUnasked, listenForAnnouncements } from '../../test-utils/announced';
import { checkInRadio } from '../../test-utils/checkInFixtures';
import { asPhone } from '../../test-utils/platform';
import { activateSlide } from '../../test-utils/slideGesture';
import { safetyRadio } from '../../test-utils/safetyFixtures';
import { DALE, FakeHelp, FakeOverdue, HERE, NEAR } from '../../test-utils/safetyRadioFakes';
import { alertStore } from '../alertStore';
import type { IncomingAlert as Alert } from '../alerts';
import { AskForHandSheet } from '../components/AskForHandSheet';
import { IncomingAlert } from '../components/IncomingAlert';
import { StillOutPrompt } from '../components/StillOutPrompt';
import { SafetyRadioContext, type SafetyRadio } from '../SafetyRadio';
import { HELP_NOT_STARTED, STILL_OUT } from '../wording';

jest.mock('expo-router', () => ({ router: { navigate: jest.fn() } }));

afterEach(() => jest.restoreAllMocks());

const ASK = 'Slide to ask for a hand';
const STOP = 'I’m OK, stop asking';

/** A party's safety radio with our own Ask for a Hand and "Still out?" scripted; Dale is known. */
function radioWith() {
  const help = new FakeHelp();
  const overdue = new FakeOverdue();
  const radio = {
    ...safetyRadio(),
    help,
    overdue,
    client: {
      ...safetyRadio().client,
      nodes: new Map([[DALE, { num: DALE, user: { longName: 'Dale' } }]]),
    },
  } as unknown as SafetyRadio;
  return { radio, help, overdue };
}

function renderWith(ui: ReactNode, safety: SafetyRadio | null, checkIn: CheckInRadio | null) {
  return render(
    <SafetyRadioContext.Provider value={safety}>
      <CheckInRadioContext.Provider value={checkIn}>{ui}</CheckInRadioContext.Provider>
    </SafetyRadioContext.Provider>,
  );
}

const asking = (over: Partial<HelpState> = {}): HelpState => ({
  id: 7,
  status: 'sending',
  attempts: 2,
  acknowledgedBy: [],
  responses: [],
  startedAt: 0,
  ...over,
});

describe('Ask for a Hand sheet: before it is sent', () => {
  const sheet = <AskForHandSheet visible onClose={() => undefined} />;

  it('with no radio, offers pairing in place of the slide', async () => {
    await renderWith(sheet, null, null);
    expect(screen.getByText(radioCopy.needsRadio.askForHand)).toBeTruthy();
    expect(screen.queryByRole('button', { name: ASK })).toBeNull();
  });

  it('says who it pings, and the slide asks', async () => {
    const { radio, help } = radioWith();
    await renderWith(sheet, radio, null);
    expect(
      screen.getByText(
        'Pings your party with where you are, and keeps trying until someone sees it.',
      ),
    ).toBeTruthy();
    await activateSlide(ASK);
    expect(help.ask).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(HELP_NOT_STARTED)).toBeNull();
  });

  it('sharing zone only, says its exact location goes with it', async () => {
    const { radio } = radioWith();
    const sharing = { privacy: { policy: 'zone', showExact: false, on: () => () => {} } };
    const checkIn = {
      ...checkInRadio('club'),
      sharing: {
        ...sharing,
        share: 'zone',
        policyWaiting: false,
        current: null,
        on: () => () => {},
      },
    } as unknown as CheckInRadio;
    await renderWith(sheet, radio, checkIn);
    expect(screen.getByText(new RegExp(helpSharesExactNotice('party')))).toBeTruthy();
  });
});

describe('Ask for a Hand sheet: a send that does not start', () => {
  it.each([
    [false, true],
    [true, false],
  ])('kept on the phone %s: says it did not go %s, and keeps the slide', async (saved, says) => {
    const { radio, help } = radioWith();
    help.saved = saved;
    help.ask.mockImplementation(() => {
      throw new Error('no radio link');
    });
    await renderWith(<AskForHandSheet visible onClose={() => undefined} />, radio, null);
    await activateSlide(ASK);
    expect(!!screen.queryByText(HELP_NOT_STARTED)).toBe(says);
    expect(screen.getByRole('button', { name: ASK })).toBeTruthy();
  });
});

describe('Ask for a Hand sheet: while it is open', () => {
  it('shows who has seen it, and I’m OK ends it', async () => {
    const { radio, help } = radioWith();
    help.current = asking({ status: 'acknowledged', acknowledgedBy: [DALE] });
    await renderWith(<AskForHandSheet visible onClose={() => undefined} />, radio, null);
    expect(screen.getByText('Seen by Dale')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: STOP }));
    expect(help.cancel).toHaveBeenCalledTimes(1);
  });

  it('once ended, says how it ended beside a new slide', async () => {
    const { radio, help } = radioWith();
    help.current = asking();
    await renderWith(<AskForHandSheet visible onClose={() => undefined} />, radio, null);
    expect(screen.getByText('Sent twice. It keeps trying until someone sees it.')).toBeTruthy();
    await act(async () => help.set(asking({ status: 'cancelled', acknowledgedBy: [DALE] })));
    expect(screen.getByText('Seen by Dale.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: STOP })).toBeNull();
    expect(screen.getByRole('button', { name: ASK })).toBeTruthy();
  });
});

// Audit (2026-12-13): the progress was a live region only, which VoiceOver never reads.
describe('Ask for a Hand sheet: its progress is read out on iOS and Android alike', () => {
  it.each(['ios', 'android'] as const)(
    'on %s: sent, seen, and a send that did not go',
    async (os) => {
      asPhone(os);
      const announce = listenForAnnouncements();
      const { radio, help } = radioWith();
      help.current = asking();
      const view = await renderWith(
        <AskForHandSheet visible onClose={() => undefined} />,
        radio,
        null,
      );
      // Title and detail as one: two announcements in a row cut each other off on iOS.
      expect(heardUnasked(view.container, announce)).toContain(
        'Asking your party for a hand. Sent twice. It keeps trying until someone sees it.',
      );
      await act(async () => help.set(asking({ status: 'acknowledged', acknowledgedBy: [DALE] })));
      expect(heardUnasked(view.container, announce)).toContain(
        'Seen by Dale. They know where you are.',
      );

      await act(async () => help.set(null));
      help.ask.mockImplementation(() => {
        throw new Error('no radio link');
      });
      await activateSlide(ASK);
      expect(heardUnasked(view.container, announce)).toContain(HELP_NOT_STARTED);
    },
  );
});

describe('"Still out?" at our own deadline', () => {
  const prompt: SelfPromptEvent = { overdueAt: Date.UTC(2026, 10, 26, 23, 30), alertAt: 0 };

  it('Extend and Slide to check out reach our check-in; cleared, it goes', async () => {
    const { radio, overdue } = radioWith();
    overdue.selfPrompt = prompt;
    const checkIn = checkInRadio('party');
    await renderWith(<StillOutPrompt />, radio, checkIn);
    expect(screen.getByText(STILL_OUT)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: /^Extend \d+ min$/ }));
    expect(checkIn.checkIns.extend).toHaveBeenCalledTimes(1);
    await activateSlide(SLIDE_TO_CHECK_OUT);
    expect(checkIn.checkIns.checkOut).toHaveBeenCalledTimes(1);

    await act(async () => overdue.fire('selfPromptCleared', { reason: 'checkedOut' }));
    expect(screen.queryByText(STILL_OUT)).toBeNull();
  });

  it('shows nothing with no check-in radio', async () => {
    const { radio, overdue } = radioWith();
    overdue.selfPrompt = prompt;
    await renderWith(<StillOutPrompt />, radio, null);
    expect(screen.queryByText(STILL_OUT)).toBeNull();
  });
});

const overdueAlert: Alert = {
  kind: 'overdue',
  key: 'overdue:1',
  node: DALE,
  name: 'Dale',
  heardAt: 0,
  pin: NEAR,
  seen: false,
};

describe("Another hunter's alert", () => {
  it('Show on map puts it away and opens the Map tab; Close only puts it away', async () => {
    const markSeen = jest.spyOn(alertStore, 'markSeen').mockImplementation(() => undefined);
    await renderWith(<IncomingAlert alert={overdueAlert} me={HERE} />, radioWith().radio, null);
    // An overdue hunter is not asking: no answers to give.
    expect(screen.queryByRole('button', { name: /coming/i })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Show on map' }));
    expect(markSeen).toHaveBeenCalledWith('overdue:1');
    expect(router.navigate).toHaveBeenCalledWith('/');
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(markSeen).toHaveBeenCalledTimes(2);
    expect(router.navigate).toHaveBeenCalledTimes(1);
  });

  it("stays up through Android's back button: only an answer or Close puts it away", async () => {
    const view = await renderWith(
      <IncomingAlert alert={overdueAlert} me={HERE} />,
      radioWith().radio,
      null,
    );
    const [modal] = view.container.queryAll(
      (node) => typeof node.props.onRequestClose === 'function',
    );
    await act(async () => modal!.props.onRequestClose());
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();
  });
});

describe('VoiceOver escape on a full-screen alert', () => {
  // Audit 2026-12-13: VoiceOver's escape (two-finger scrub) does what Close does.
  it('VoiceOver escape puts it away as Close does; "Still out?" has no Close and no escape', async () => {
    const markSeen = jest.spyOn(alertStore, 'markSeen').mockImplementation(() => undefined);
    const escapes = () =>
      screen.container.queryAll((node) => typeof node.props.onAccessibilityEscape === 'function');
    await renderWith(<IncomingAlert alert={overdueAlert} me={HERE} />, radioWith().radio, null);
    const [escape] = escapes();
    await act(async () => escape!.props.onAccessibilityEscape());
    expect(markSeen).toHaveBeenCalledWith('overdue:1');

    const { radio, overdue } = radioWith();
    overdue.selfPrompt = { overdueAt: 0, alertAt: 0 };
    await renderWith(<StillOutPrompt />, radio, checkInRadio('party'));
    expect(screen.getByText(STILL_OUT)).toBeTruthy();
    expect(escapes()).toEqual([]);
  });
});
