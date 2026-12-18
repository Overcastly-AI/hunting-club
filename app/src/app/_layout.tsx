import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { SQLiteProvider, type SQLiteDatabase } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { useEffect, type ReactNode } from 'react';

import { ClubProvider } from '../club/ClubProvider';
import { createAppClubServices } from '../club/cloud';
import { signedInUserId } from '../club/signedIn';
import { DatabaseGate, RootErrorBoundary, ScreensErrorBoundary } from '../crash/ErrorBoundary';
import { installErrorLog } from '../crash/globalHandler';
import { startCrashReporting } from '../crash/sentry';
import { DATABASE_NAME, initDatabase } from '../db';
import { keepDatabaseOffBackup } from '../db/backup';
import { loadLastKnownPlace, saveLastKnownPlace } from '../db/appState';
import { persistLastKnownPlace } from '../map/lastKnownPlace';
import { ProfileProvider } from '../profile/ProfileProvider';
import { AppRadioProvider } from '../radio/AppRadioProvider';
import { screenshotMode } from '../screenshot';
import { keepSplashUp, useHideSplashOnceDrawn } from '../startup/splash';
import { fontSources, statusBarStyleOf, ThemeProvider, useUiTheme } from '../theme';
import { DialogHost, StatusBarBand } from '../ui';
import { useAppDatabase } from '../db/useAppDatabase';

// Crash reporting first (off without a DSN or when the hunter turned it off), then the on-phone
// error log, so a fatal JavaScript error is logged and then reported (src/crash).
startCrashReporting();
installErrorLog();

// The splash stays up until the first screen is drawn in the saved theme (AppStack).
keepSplashUp();

/** Last resort for an error in the providers themselves (src/crash/ErrorBoundary). */
export const ErrorBoundary = RootErrorBoundary;

/**
 * Club sign-in and API clients (inert for free users: nothing is called until they join). The
 * dev-only screenshot mode signs its sample admin in, with no club service (src/screenshot).
 */
const clubServices = screenshotMode?.clubServices ?? createAppClubServices();
/** The signed-in club account, if any: a rename is queued for its clubs only then. */
const clubAccount = () => signedInUserId(clubServices.session);

/**
 * Sets up the database once opened (its folder exists by then): off iOS backup, as Android's is
 * off Google's (db/backup.ts), then migrations.
 */
const setUpDatabase = async (db: SQLiteDatabase): Promise<void> => {
  keepDatabaseOffBackup(db.databasePath);
  await (screenshotMode?.initDatabase ?? initDatabase)(db);
};

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(fontSources);
  const fontsSettled = fontsLoaded || fontError !== null;

  // The splash stays up meanwhile; it hides once AppStack draws (useHideSplashOnceDrawn).
  if (!fontsSettled) {
    return null;
  }

  return (
    // A database from a newer app asks for an update instead of failing to start.
    <DatabaseGate>
      <SQLiteProvider databaseName={DATABASE_NAME} onInit={setUpDatabase}>
        <AppProviders>
          {/* A screen that fails to draw is replaced on its own: the database, radio and check-in
              above it keep running (without this React removes the whole app, as in the 0.1.0 (4)
              TestFlight crash). */}
          <ScreensErrorBoundary>
            <AppStack />
          </ScreensErrorBoundary>
        </AppProviders>
      </SQLiteProvider>
    </DatabaseGate>
  );
}

/**
 * Every screen, on the current theme's background, with status bar icons that read on it (dark in
 * red light, which draws nothing white: theme/statusBar.ts), over the theme's band behind the
 * status bar (ember in red light: StatusBarBand), drawn over every screen, the map's too. Its first
 * frame is the app's first in the saved theme, so the launch splash hides then.
 */
export function AppStack() {
  const ui = useUiTheme();
  useHideSplashOnceDrawn();
  return (
    <>
      <StatusBar style={statusBarStyleOf(ui)} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: ui.colors.card },
          // The app is portrait; only the clubhouse board turns landscape (and the dev-only
          // screenshot mode follows the phone, for its pass on its side).
          orientation: screenshotMode?.orientation ?? 'portrait',
        }}
      >
        {/* No swipe-back on the board either: only Leave board, held, leaves it (a bump on the
            wall tablet never does; Android's back button is ignored there too). */}
        <Stack.Screen name="board" options={{ orientation: 'landscape', gestureEnabled: false }} />
        {/* No swipe-back on Check In: its main action is a sideways slide, and iOS (from 26 a
            swipe anywhere on the screen, before that one from the left edge, where the thumb
            rests) would take that drag and go back to the map. Back is the screen's close
            button (and Android's back). */}
        <Stack.Screen name="check-in" options={{ gestureEnabled: false }} />
      </Stack>
      <StatusBarBand />
      {/* Every question and note (confirm, inform), drawn in the app's theme. */}
      <DialogHost />
    </>
  );
}

/**
 * App-wide state that needs the database: the theme choice, the hunter's profile,
 * their clubs, then the radio; and the phone's last place.
 */
function AppProviders({ children }: { children: ReactNode }) {
  const db = useAppDatabase();
  // The phone's last place (where every map opens before a fix), kept between runs.
  useEffect(
    () =>
      persistLastKnownPlace({
        load: () => loadLastKnownPlace(db),
        save: (at) => saveLastKnownPlace(db, at),
      }),
    [db],
  );
  // The dev-only screenshot mode puts its stand-in radio here instead (src/screenshot).
  const Radio = screenshotMode?.RadioStandIn ?? AppRadioProvider;
  return (
    <ThemeProvider db={db}>
      <ProfileProvider db={db} signedInUserId={clubAccount}>
        <ClubProvider services={clubServices}>
          <Radio>{children}</Radio>
        </ClubProvider>
      </ProfileProvider>
    </ThemeProvider>
  );
}
