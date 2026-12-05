// WP3 (docs/research/ux-journeys-2026-12-05.md, H4): with no radio, Check In, Ask for a Hand and
// Chat each show the one shared block with "Pair your radio", never a dead end, and Ask for a
// Hand's stays calm (no warning or alarm colours).
import { uiThemes } from '@huntclub/design';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { ReactElement } from 'react';

import { ChatScreen } from '../../chat/ChatScreen';
import { CheckInScreen, WHERE_ARE_YOU_HUNTING } from '../../checkin/CheckInScreen';
import { AskForHandSheet } from '../../safety/components/AskForHandSheet';
import { answerPermissionAlerts } from '../../test-utils/alerts';
import { colorsOnScreen } from '../../test-utils/themeAudit';
import { radioCopy } from '../copy';
import type { RadioContextValue } from '../RadioProvider';
import { PAIR_RADIO_ROUTE } from '../routes';
import { NeedsRadio } from '../ui/NeedsRadio';

jest.mock(
  '@maplibre/maplibre-react-native',
  () => jest.requireActual('../../test-utils/fakeMapLibre').fakeMapLibreModule,
);
jest.mock('expo-router', () => ({ router: { push: jest.fn(), navigate: jest.fn() } }));

// The radio link the block reads (null: drawn outside a RadioProvider, as in these hosts).
let mockLink: Partial<RadioContextValue> | null = null;
jest.mock('../RadioProvider', () => ({
  ...jest.requireActual('../RadioProvider'),
  useOptionalRadio: () => mockLink,
}));

beforeEach(() => {
  answerPermissionAlerts();
  mockLink = null;
  jest.mocked(router.push).mockClear();
});

const RIDGE_RADIO = { peripheralId: 'A', name: 'Ridge radio', pairedAt: 0 };

const pairButton = () => screen.getByRole('button', { name: radioCopy.pair.title });

const HOSTS: Record<string, { ui: () => ReactElement; ready: string; reason: string }> = {
  'Check In': {
    ui: () => <CheckInScreen />,
    ready: WHERE_ARE_YOU_HUNTING,
    reason: radioCopy.needsRadio.checkIn,
  },
  'Ask for a Hand': {
    ui: () => <AskForHandSheet visible onClose={() => undefined} />,
    ready: radioCopy.needsRadio.askForHand,
    reason: radioCopy.needsRadio.askForHand,
  },
  Chat: { ui: () => <ChatScreen />, ready: 'Chat', reason: radioCopy.needsRadio.chat },
};

describe.each(Object.entries(HOSTS))('%s with no radio', (_name, host) => {
  it('says why it needs the radio and pairs one from "Pair your radio"', async () => {
    await render(host.ui());
    await screen.findByText(host.ready);
    expect(screen.getByText(host.reason)).toBeTruthy();
    expect(screen.getByText(radioCopy.link.none)).toBeTruthy();
    expect(screen.queryByText(/Connect your radio/)).toBeNull();

    await fireEvent.press(pairButton());
    expect(router.push).toHaveBeenCalledWith(PAIR_RADIO_ROUTE);
  });
});

describe('Check In with no radio', () => {
  it('shows the way to pair in place of a slide that cannot work', async () => {
    await render(<CheckInScreen />);
    await screen.findByText(WHERE_ARE_YOU_HUNTING);
    expect(screen.queryByText('Slide to check in')).toBeNull();
    expect(pairButton()).toBeTruthy();
  });
});

describe('Ask for a Hand with no radio', () => {
  it('stays calm: no slide, and no warning or alarm colours in either theme', async () => {
    const { container } = await render(<AskForHandSheet visible onClose={() => undefined} />);
    await screen.findByText(radioCopy.needsRadio.askForHand);
    expect(screen.queryByText('Slide to ask for a hand')).toBeNull();

    const alarm = Object.values(uiThemes).flatMap((ui) =>
      (['warning', 'warning-tint', 'destructive', 'destructive-tint'] as const).map((name) =>
        ui.colors[name].toUpperCase(),
      ),
    );
    const drawn = colorsOnScreen(container).map((c) => c.toUpperCase());
    expect(drawn.filter((c) => alarm.includes(c))).toEqual([]);
  });
});

describe('NeedsRadio', () => {
  it('names a paired radio coming back, with no Pair button', async () => {
    mockLink = { link: 'reconnecting', pairedRadio: RIDGE_RADIO };
    await render(<NeedsRadio reason={radioCopy.needsRadio.chat} />);
    expect(screen.getByText(radioCopy.link.reconnecting)).toBeTruthy();
    expect(screen.queryByRole('button', { name: radioCopy.pair.title })).toBeNull();
  });

  it('offers Pair your radio when the paired radio has dropped for good', async () => {
    mockLink = { link: 'disconnected', pairedRadio: RIDGE_RADIO };
    await render(<NeedsRadio reason={radioCopy.needsRadio.chat} />);
    expect(screen.getByText(radioCopy.link.disconnected)).toBeTruthy();
    await fireEvent.press(pairButton());
    expect(router.push).toHaveBeenCalledWith(PAIR_RADIO_ROUTE);
  });
});
