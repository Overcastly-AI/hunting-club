import {
  AndroidHaptics,
  ImpactFeedbackStyle,
  impactAsync,
  NotificationFeedbackType,
  notificationAsync,
  performAndroidHapticsAsync,
} from 'expo-haptics';
import { Platform } from 'react-native';

/**
 * The field actions that answer with a touch of feedback (Product, 2026-12-17, via the UI
 * Director): the radio linked, a Check In slid to confirm, and an Ask for a Hand sent.
 */
export type HapticAction = 'radioLinked' | 'checkedIn' | 'askedForHand';

type Play = () => Promise<void>;
type Feel = Record<'ios' | 'android', Play>;

/**
 * Each feel on each phone, through the phone's own haptics engine so the phone's setting is
 * respected: iOS's feedback generators stay still with System Haptics off; Android's view
 * haptics (no vibrator, no VIBRATE permission) with Touch feedback off. One feel each, the same
 * on both: never a pattern, never anything like an alarm.
 */
const SUCCESS: Feel = {
  ios: () => notificationAsync(NotificationFeedbackType.Success),
  android: () => performAndroidHapticsAsync(AndroidHaptics.Confirm),
};
const LIGHT: Feel = {
  ios: () => impactAsync(ImpactFeedbackStyle.Light),
  android: () => performAndroidHapticsAsync(AndroidHaptics.Context_Click),
};

/** What each action feels like: a success for done, a light tap for Ask for a Hand sent. */
export const HAPTIC_FEEL: Record<HapticAction, Feel> = {
  radioLinked: SUCCESS,
  checkedIn: SUCCESS,
  askedForHand: LIGHT,
};

/** Silence: feedback is a nicety, never a reason for an action to fail. */
const ignore = () => undefined;

/**
 * The app's one way to give haptic feedback (expo-haptics): plays `action`'s feel on iOS and
 * Android alike, and does nothing anywhere else, or where the phone has no haptics or the native
 * module throws or rejects. Never waits and never throws.
 */
export function haptic(action: HapticAction): void {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return;
  try {
    HAPTIC_FEEL[action][Platform.OS]().catch(ignore);
  } catch {
    // No haptics on this phone (the native module is missing or threw): nothing to feel.
  }
}
