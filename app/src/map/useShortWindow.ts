import { isShortWindow } from '@huntclub/design';
import { useWindowDimensions } from 'react-native';

/**
 * Whether the app's window is short (a phone on its side, or a short split-screen window): the
 * one rule the web reads as SHORT_MEDIA (`isShortWindow`). The map's sheet then takes its short
 * peek (`sheetPeek('app', true)`), so the map keeps its share on both platforms.
 */
export function useShortWindow(): boolean {
  const { width, height } = useWindowDimensions();
  return isShortWindow(width, height);
}
