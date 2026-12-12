// Module stand-ins for the sample app (sampleApp.tsx), kept apart from it so that a test's
// jest.mock factories can load them without loading the app:
//   jest.mock('../../screenshot', () => jest.requireActual('../../test-utils/sampleAppModules').screenshotModeOn);
//   jest.mock('expo-sqlite', () => jest.requireActual('../../test-utils/sampleAppModules').fakeSqliteModule);
//   jest.mock('expo-font', () => jest.requireActual('../../test-utils/sampleAppModules').loadedFontsModule);
import { Fragment, useEffect, useState, type ReactNode } from 'react';

import type { SqlDatabase } from '../db/types';
import { createTestDatabase } from './nodeSqlite';

/** The screenshot mode, on (its module's export, as a dev build started for screenshots has it). */
export const screenshotModeOn = {
  get screenshotMode() {
    return (
      sampleMode ??
      (sampleMode = (
        jest.requireActual('../screenshot/mode') as typeof import('../screenshot/mode')
      ).startScreenshotMode())
    );
  },
};
let sampleMode: ReturnType<typeof import('../screenshot/mode').startScreenshotMode> | undefined;

/** The phone's database, opened by the stand-in SQLiteProvider below. */
const opened: { db: SqlDatabase | null } = { db: null };

/**
 * expo-sqlite on Node's SQLite: SQLiteProvider opens a fresh in-memory database, runs its
 * `onInit` (the app's, or the screenshot mode's sample data), then draws the app over it.
 */
export const fakeSqliteModule = {
  useSQLiteContext: () => opened.db,
  SQLiteProvider(props: { onInit: (db: SqlDatabase) => Promise<void>; children: ReactNode }) {
    const [ready, setReady] = useState(false);
    const { onInit } = props;
    useEffect(() => {
      const db = createTestDatabase();
      void onInit(db).then(() => {
        opened.db = db;
        setReady(true);
      });
    }, [onInit]);
    return ready ? <Fragment>{props.children}</Fragment> : null;
  },
};

/** expo-font with the app's fonts loaded. */
export const loadedFontsModule = {
  ...jest.requireActual<typeof import('expo-font')>('expo-font'),
  useFonts: () => [true, null],
};
