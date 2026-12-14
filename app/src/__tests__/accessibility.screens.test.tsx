/**
 * Onboarding steps and safety alerts rendered at 200 % text size, checked with
 * the shared audit (test-utils/a11yAudit): 48 px targets, spoken labels, and
 * no text that is cut short, shrunk, capped or clipped. Every other screen is
 * built from the shared controls audited at the end, and is covered by the
 * source scans in accessibility.test.ts.
 */
import type { SelfPromptEvent } from '@huntclub/core';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { Pressable, Text, View } from 'react-native';

import { CheckInRadioContext, type CheckInRadio } from '../checkin/CheckInRadio';
import { OptionButtons } from '../components/OptionButtons';
import { SlideToConfirm } from '../components/SlideToConfirm';
import { onboardingCopy } from '../onboarding/copy';
import { MapDownloadStep } from '../onboarding/MapDownloadStep';
import { NameStep } from '../onboarding/NameStep';
import { OnboardingScreen } from '../onboarding/OnboardingScreen';
import { PermissionsStep } from '../onboarding/PermissionsStep';
import { PartyStep } from '../party/PartyStep';
import { PairRadioStep } from '../radio/ui/PairRadioStep';
import type { IncomingAlert as Alert } from '../safety/alerts';
import { HeardHelpBanner } from '../safety/components/HeardHelpBanner';
import { HeardHelpSheet } from '../safety/components/HeardHelpSheet';
import { IncomingAlert } from '../safety/components/IncomingAlert';
import { StillOutPrompt } from '../safety/components/StillOutPrompt';
import { SafetyRadioContext } from '../safety/SafetyRadio';
import { a11yProblems, setLargeText, unreachableActions } from '../test-utils/a11yAudit';
import { answerPermissionAlerts } from '../test-utils/alerts';
import { placePhone } from '../test-utils/fakeMapLibre';
import { renderWithRadio } from '../test-utils/renderWithRadio';
import { resetBluetoothForTests } from '../test-utils/resetBluetooth';
import { safetyRadio } from '../test-utils/safetyFixtures';
import { DALE, HERE, NEAR, connectedSafetyRadio } from '../test-utils/safetyRadioFakes';
import { AppMessageType } from '@huntclub/mesh';
import {
  BUTTON_SIZES,
  BUTTON_VARIANTS,
  Button,
  Checkbox,
  RadioGroup,
  RadioGroupItem,
  Switch,
  Tabs,
  TabsList,
  TabsTrigger,
  TextField,
} from '../ui';

jest.mock(
  'react-native-ble-manager',
  () => jest.requireActual('../test-utils/fakeBleManager').fakeBleManagerModule,
);
jest.mock(
  '@maplibre/maplibre-react-native',
  () => jest.requireActual('../test-utils/fakeMapLibre').fakeMapLibreModule,
);
jest.mock(
  'expo-notifications',
  () => jest.requireActual('../test-utils/fakeNotifications').fakeNotificationsModule,
);

beforeEach(() => {
  resetBluetoothForTests();
  setLargeText();
});

/** Renders without a radio and returns the screen's accessibility problems. */
async function audit(ui: ReactElement) {
  const view = await render(ui);
  return a11yProblems(view.container);
}

describe('onboarding at 200 % text', () => {
  it('welcome', async () => {
    const { view } = await renderWithRadio(
      <OnboardingScreen
        onFinish={jest.fn()}
        onProfile={jest.fn()}
        onClubCode={jest.fn()}
        onDownloadMap={jest.fn()}
      />,
    );
    expect(a11yProblems(view.container)).toEqual([]);
  });

  it('pair your radio', async () => {
    const { view } = await renderWithRadio(<PairRadioStep onNext={jest.fn()} onSkip={jest.fn()} />);
    expect(a11yProblems(view.container)).toEqual([]);
  });

  it('party', async () => {
    const { view } = await renderWithRadio(<PartyStep onNext={jest.fn()} onClubCode={jest.fn()} />);
    expect(a11yProblems(view.container)).toEqual([]);
  });

  it('name and initials', async () => {
    expect(await audit(<NameStep onNext={jest.fn()} onSkip={jest.fn()} />)).toEqual([]);
  });

  it('name prompt, prefilled from the radio', async () => {
    expect(
      await audit(
        <NameStep
          radio={{ longName: 'Dale Earl', shortName: 'DE' }}
          onNext={jest.fn()}
          onSkip={jest.fn()}
        />,
      ),
    ).toEqual([]);
  });

  it('permissions', async () => {
    expect(await audit(<PermissionsStep onNext={jest.fn()} />)).toEqual([]);
  });
});

describe('onboarding at 200 % text', () => {
  it('map download, with its download sheet open', async () => {
    answerPermissionAlerts();
    placePhone({ lat: 46, lon: -94 });
    const view = await render(<MapDownloadStep onNext={jest.fn()} onDownload={jest.fn()} />);
    await fireEvent.press(screen.getByRole('button', { name: onboardingCopy.map.findArea }));
    expect(screen.getByText(onboardingCopy.map.sheetIntro)).toBeTruthy();
    expect(a11yProblems(view.container)).toEqual([]);
  });
});

/**
 * A full-screen alert at 200 % text: audited, and every action (answers, Close, Extend, the slide
 * to check out) in its scroll view, so none can end up off a small phone's screen.
 */
async function auditAlert(ui: ReactElement) {
  const view = await render(ui);
  const actions = view.container.queryAll((node) => node.props.accessibilityRole === 'button');
  expect(actions.length).toBeGreaterThan(0);
  return [...a11yProblems(view.container), ...unreachableActions(view.container)];
}

describe('safety alerts at 200 % text', () => {
  const alert = (over: Partial<Alert>): Alert => ({
    kind: 'help',
    key: 'help:1:1',
    node: 1,
    name: 'Cody Hart',
    heardAt: 0,
    pin: { lat: 46, lon: -94 },
    place: { kind: 'spot', name: 'Oak ridge' },
    note: 'Need a hand dragging',
    seen: false,
    ...over,
  });

  it.each([
    ['help', alert({})],
    ['overdue', alert({ kind: 'overdue', key: 'overdue:1:1', note: undefined })],
  ])('%s alert', async (_kind, incoming) => {
    const problems = await auditAlert(
      <IncomingAlert alert={incoming} me={{ lat: 46.01, lon: -94 }} onShowOnMap={jest.fn()} />,
    );
    expect(problems).toEqual([]);
  });

  it('help alert with its answers, the map line and the open request', async () => {
    const { client, radio, store, stop } = connectedSafetyRadio();
    client.hear({ type: AppMessageType.HelpRequest, id: 5, sender: DALE, time: 0, pin: NEAR });
    const problems = await audit(
      <SafetyRadioContext.Provider value={radio}>
        <IncomingAlert alert={store.getSnapshot()[0]} me={HERE} onShowOnMap={jest.fn()} />
        <HeardHelpBanner onOpen={jest.fn()} style={{}} />
        <HeardHelpSheet visible me={HERE} onShowOnMap={jest.fn()} onClose={jest.fn()} />
      </SafetyRadioContext.Provider>,
    );
    expect(screen.getAllByText('I’m coming')).toHaveLength(2);
    expect(problems).toEqual([]);
    stop();
  });

  it('"Still out?" prompt', async () => {
    const prompt: SelfPromptEvent = { overdueAt: 0, alertAt: 10 * 60_000 };
    const safety = safetyRadio(prompt);
    const checkIn = { audience: 'party', graceMinutes: 30 } as unknown as CheckInRadio;
    const problems = await auditAlert(
      <SafetyRadioContext.Provider value={safety}>
        <CheckInRadioContext.Provider value={checkIn}>
          <StillOutPrompt />
        </CheckInRadioContext.Provider>
      </SafetyRadioContext.Provider>,
    );
    expect(screen.getByText('Still out?')).toBeTruthy();
    expect(problems).toEqual([]);
  });
});

describe('shared controls at 200 % text (every tappable thing outside the map)', () => {
  it.each(BUTTON_VARIANTS)('%s button, every size: a 48 hit area', async (variant) => {
    expect(
      await audit(
        <View>
          {BUTTON_SIZES.map((size) => (
            <Button
              key={size}
              variant={variant}
              size={size}
              label="Check in"
              detail="Pings your party"
              onPress={jest.fn()}
            />
          ))}
        </View>,
      ),
    ).toEqual([]);
  });

  it('radio group, tabs, switch, checkbox, option buttons, slider and text field', async () => {
    const problems = await audit(
      <View>
        <RadioGroup value="most" onValueChange={jest.fn()}>
          <RadioGroupItem value="most" label="Most detail" detail="About 40 MB" />
        </RadioGroup>
        <Tabs value="party" onValueChange={jest.fn()}>
          <TabsList>
            <TabsTrigger value="party" label="Party" />
            <TabsTrigger value="direct" label="Direct" />
          </TabsList>
        </Tabs>
        <Switch checked accessibilityLabel="Stands" onCheckedChange={jest.fn()} />
        <Checkbox checked accessibilityLabel="Share" onCheckedChange={jest.fn()} />
        <OptionButtons options={['Buck', 'Doe'] as const} onPress={jest.fn()} />
        <SlideToConfirm label="Slide to ask for a hand" tone="help" onConfirm={jest.fn()} />
        <TextField label="Name this area (optional)" />
      </View>,
    );
    expect(problems).toEqual([]);
  });
});

describe('the audit itself', () => {
  it('catches small, unlabelled and truncated controls', async () => {
    const problems = await audit(
      <View style={{ height: 40 }}>
        <Pressable accessibilityRole="button" style={{ minHeight: 30 }} onPress={jest.fn()}>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.3}>
            Go
          </Text>
        </Pressable>
      </View>,
    );
    expect(problems).toEqual([
      'View has no spoken label',
      'View hits 30 px tall (min 48)',
      'Text "Go" is cut to 1 line(s)',
      'Text "Go" stops growing at 1.3×',
      'Text "Go" sits in a fixed-height View',
    ]);
  });

  it('counts hitSlop: a box drawn under 48 passes only when its hit area reaches 48', async () => {
    const control = (slop: number) => (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Slop ${slop}`}
        hitSlop={{ top: slop, bottom: slop, left: slop, right: slop }}
        style={{ width: 40, height: 40 }}
        onPress={jest.fn()}
      />
    );
    expect(await audit(control(4))).toEqual([]);
    expect(await audit(control(2))).toEqual([
      'View "Slop 2" hits 44 px tall (min 48)',
      'View "Slop 2" hits 44 px wide (min 48)',
    ]);
  });
});
