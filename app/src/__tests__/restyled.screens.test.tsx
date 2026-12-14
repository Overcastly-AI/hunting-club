/**
 * The screens restyled in the redesign (P5b: Map controls and bottom sheet, Chat, Check In;
 * P5c: onboarding states, sign-in, Join club, the Clubhouse board, Legal, the map's layer and
 * download sheets, Pair your radio; map-first M3: the top plate and readout strip, hunter and
 * stand markers, the bottom sheet's states, Check In for a club; map chrome: the top pill and its
 * card, the icon stack, the sheet with detents) at 200 % text: the shared
 * audit (48 px targets, spoken labels, nothing clipped) and the spoken labels each screen had
 * before. Then the same screens in the light theme, where every colour must come from the
 * light theme's tokens (or the basemap pictures, which are imagery and the same in both), and
 * in red light. And at the app's own Text size of 200 % on a phone left at 100 %.
 */
import { darkTheme, textScaleFor } from '@huntclub/design';
import { privacyPolicy } from '@huntclub/shared';
import { screen } from '@testing-library/react-native';

import { LegalScreen } from '../about/LegalScreen';
import { a11yProblems, setLargeText, setPhoneTextAt100 } from '../test-utils/a11yAudit';
import { resetBluetoothForTests } from '../test-utils/resetBluetooth';
import { uiText } from '../theme';
import { mapPictureColors, offThemeColors } from '../test-utils/themeAudit';
import { showCase } from '../test-utils/restyledCase';
import { MAP_CASES } from '../test-utils/restyledMapCases';
import { SCREEN_CASES } from '../test-utils/restyledScreenCases';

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
jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() } }));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: jest.fn() }));
// The board's map is the shared map layers (map colours stay fixed); its list pane is under test.
jest.mock('../board/components/BoardMap', () => ({ BoardMap: () => null }));

beforeEach(() => {
  resetBluetoothForTests();
  setLargeText();
});

const CASES = { ...MAP_CASES, ...SCREEN_CASES };

describe('restyled screens at 200 % text', () => {
  it.each(Object.entries(CASES))('%s', async (_name, c) => {
    const container = await showCase(c);
    expect(a11yProblems(container)).toEqual([]);
    for (const name of c.buttons ?? []) {
      expect(screen.getAllByRole(/^(button|tab)$/, { name }).length).toBeGreaterThan(0);
    }
    for (const name of c.switches ?? []) expect(screen.getByRole('switch', { name })).toBeTruthy();
    for (const label of c.fields ?? []) expect(screen.getByLabelText(label)).toBeTruthy();
  });
});

describe('restyled screens at the app’s own 200 % Text size, the phone at 100 %', () => {
  beforeEach(setPhoneTextAt100);
  afterEach(() => jest.restoreAllMocks());

  it.each(Object.entries(CASES))('%s', async (_name, c) => {
    const { factor } = textScaleFor('200', 1);
    const container = await showCase(c, 'dark', '200');
    expect(a11yProblems(container, { textFactor: factor })).toEqual([]);
  });

  it('the check itself catches text left at its base size', async () => {
    const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
    const { factor } = textScaleFor('200', 1);
    expect(factor).toBe(2);
    const container = await showCase(
      { ui: () => <Text style={uiText('body')}>Creek Stand</Text>, ready: 'Creek Stand' },
      'dark',
      '200',
    );
    expect(a11yProblems(container, { textFactor: factor })).toEqual([
      expect.stringMatching(/Creek Stand.*does not follow the Text size/),
    ]);
  });
});

describe.each(['light', 'red'] as const)('restyled screens in the %s theme', (theme) => {
  it.each(Object.entries(CASES))(`%s uses only ${theme} theme colours`, async (_name, c) => {
    expect(
      offThemeColors(await showCase(c, theme), theme, c.onMap ? mapPictureColors(theme) : []),
    ).toEqual([]);
  });
});

describe('the theme check', () => {
  it('the check itself catches a colour left over from the dark theme', async () => {
    const { View } = jest.requireActual<typeof import('react-native')>('react-native');
    const leftover = await showCase(
      {
        ui: () => (
          <View style={{ backgroundColor: darkTheme.colors.plate }}>
            <LegalScreen doc={privacyPolicy} onDone={jest.fn()} />
          </View>
        ),
        ready: privacyPolicy.title,
      },
      'light',
    );
    expect(offThemeColors(leftover, 'light')).toEqual([
      `View backgroundColor ${darkTheme.colors.plate}`,
    ]);
  });
});
