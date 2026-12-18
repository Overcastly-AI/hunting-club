// The app's one haptics wrapper (Product, 2026-12-17): a success when the radio links and when
// Check In is slid to confirm, a light tap when Ask for a Hand goes out, through the phone's own
// haptics engine on iOS and on Android, and nothing at all where haptics are missing or fail.
import {
  AndroidHaptics,
  ImpactFeedbackStyle,
  impactAsync,
  NotificationFeedbackType,
  notificationAsync,
  performAndroidHapticsAsync,
} from 'expo-haptics';
import { Platform } from 'react-native';

import { haptic, HAPTIC_FEEL, type HapticAction } from '../haptics';

jest.mock('expo-haptics', () => ({
  ...jest.requireActual<typeof import('expo-haptics')>('expo-haptics'),
  notificationAsync: jest.fn(() => Promise.resolve()),
  impactAsync: jest.fn(() => Promise.resolve()),
  performAndroidHapticsAsync: jest.fn(() => Promise.resolve()),
}));

const ACTIONS: HapticAction[] = ['radioLinked', 'checkedIn', 'askedForHand'];
const original = Platform.OS;
afterEach(() => {
  Platform.OS = original;
  jest.clearAllMocks();
});

/** Every expo-haptics call made, by function and argument. */
const played = () => [
  ...jest.mocked(notificationAsync).mock.calls.map(([type]) => `notification ${type}`),
  ...jest.mocked(impactAsync).mock.calls.map(([style]) => `impact ${style}`),
  ...jest.mocked(performAndroidHapticsAsync).mock.calls.map(([type]) => `android ${type}`),
];

describe('haptic', () => {
  it('on iOS: a success notification for the radio and Check In, a light impact for Ask for a Hand', () => {
    Platform.OS = 'ios';
    for (const action of ACTIONS) haptic(action);
    expect(played()).toEqual([
      `notification ${NotificationFeedbackType.Success}`,
      `notification ${NotificationFeedbackType.Success}`,
      `impact ${ImpactFeedbackStyle.Light}`,
    ]);
  });

  it('on Android: the view haptics Confirm, and a light Context click for Ask for a Hand', () => {
    Platform.OS = 'android';
    for (const action of ACTIONS) haptic(action);
    expect(played()).toEqual([
      `android ${AndroidHaptics.Confirm}`,
      `android ${AndroidHaptics.Confirm}`,
      `android ${AndroidHaptics.Context_Click}`,
    ]);
  });

  it('never plays a warning, an error or a heavy impact: nothing like an alarm', () => {
    const feels = Object.values(HAPTIC_FEEL);
    expect(feels).toHaveLength(ACTIONS.length);
    for (const os of ['ios', 'android'] as const) {
      Platform.OS = os;
      for (const action of ACTIONS) haptic(action);
    }
    expect(played().join(' ')).not.toMatch(
      new RegExp(
        [
          NotificationFeedbackType.Warning,
          NotificationFeedbackType.Error,
          ImpactFeedbackStyle.Heavy,
          AndroidHaptics.Reject,
        ].join('|'),
      ),
    );
  });
});

describe('haptic where haptics are missing or fail', () => {
  it.each(['ios', 'android'] as const)(
    'does nothing, and never throws, when the native module throws on %s',
    (os) => {
      Platform.OS = os;
      const broken = () => {
        throw new Error('no haptics');
      };
      jest.mocked(notificationAsync).mockImplementation(broken);
      jest.mocked(impactAsync).mockImplementation(broken);
      jest.mocked(performAndroidHapticsAsync).mockImplementation(broken);
      for (const action of ACTIONS) expect(() => haptic(action)).not.toThrow();
    },
  );

  it.each(['ios', 'android'] as const)(
    'swallows a rejected call on %s (no unhandled rejection)',
    async (os) => {
      Platform.OS = os;
      const rejected = jest.fn(() => Promise.reject(new Error('unavailable')));
      jest.mocked(notificationAsync).mockImplementation(rejected);
      jest.mocked(impactAsync).mockImplementation(rejected);
      jest.mocked(performAndroidHapticsAsync).mockImplementation(rejected);
      const unhandled = jest.fn();
      process.on('unhandledRejection', unhandled);
      for (const action of ACTIONS) haptic(action);
      await new Promise((resolve) => setImmediate(resolve));
      process.off('unhandledRejection', unhandled);
      expect(rejected).toHaveBeenCalledTimes(ACTIONS.length);
      expect(unhandled).not.toHaveBeenCalled();
    },
  );

  it('does nothing on a platform with no phone haptics (the web)', () => {
    Platform.OS = 'web';
    for (const action of ACTIONS) haptic(action);
    expect(played()).toEqual([]);
  });
});
