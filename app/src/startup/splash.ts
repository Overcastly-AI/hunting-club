import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';

/** Keeps the launch splash up past the first frame (called once, as the root layout loads). */
export function keepSplashUp(): void {
  void SplashScreen.preventAutoHideAsync();
}

/**
 * Hides the launch splash once the calling component has drawn. The one rule for when the app is
 * ready: the first screen drawn in the hunter's saved theme (AppStack, under ThemeProvider, which
 * draws nothing until the saved choices load), so no frame shows the dark default or an unthemed
 * status bar in red light. The screens that stand in for the app when it cannot start (the crash
 * and update screens) call it too, so the splash never stays up over them.
 */
export function useHideSplashOnceDrawn(): void {
  useEffect(() => {
    void SplashScreen.hideAsync();
  }, []);
}
