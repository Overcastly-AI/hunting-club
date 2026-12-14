// A phone whose saved data comes from a newer app (an update rolled back, a backup from a newer
// build): the app says to update it, calmly, instead of failing to start. Same on iOS and Android.
import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { DatabaseNewerThanAppError, migrate } from '../../db/migrate';
import { migrations } from '../../db/migrations';
import { createTestDatabase } from '../../test-utils/nodeSqlite';
import { crashCopy } from '../copy';
import { DatabaseGate, ScreensErrorBoundary } from '../ErrorBoundary';
import { readErrorLog } from '../errorLog';

jest.mock(
  '../../storage/documents',
  () => jest.requireActual('../../test-utils/memoryDocuments').memoryDocumentsModule,
);

beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => undefined));
afterEach(() => jest.restoreAllMocks());

/** Stands in for SQLiteProvider, which throws what its onInit (the migrations) threw. */
function Database({ error }: { error: unknown }): never {
  throw error;
}

it('refuses a database newer than the app with its own error', async () => {
  const db = createTestDatabase();
  await db.execAsync(`PRAGMA user_version = ${migrations.length + 1}`);
  await expect(migrate(db, migrations)).rejects.toBeInstanceOf(DatabaseNewerThanAppError);
});

it('says to update the app, with nothing to retry and nothing logged as a crash', async () => {
  await render(
    <DatabaseGate>
      <Database error={new DatabaseNewerThanAppError(40, 33)} />
    </DatabaseGate>,
  );
  expect(screen.getByText(crashCopy.fallback.update.title)).toBeTruthy();
  expect(screen.getByText(crashCopy.fallback.update.body)).toBeTruthy();
  expect(screen.queryByRole('button', { name: crashCopy.fallback.retry })).toBeNull();
  expect(readErrorLog()).toEqual([]);
});

it('hands any other database error on, to the app’s crash screen', async () => {
  await render(
    <ScreensErrorBoundary>
      <DatabaseGate>
        <Database error={new Error('disk full')} />
      </DatabaseGate>
    </ScreensErrorBoundary>,
  );
  expect(screen.getByText(crashCopy.fallback.screens.title)).toBeTruthy();
  expect(screen.queryByText(crashCopy.fallback.update.title)).toBeNull();
});

it('draws what it wraps when the database opens', async () => {
  await render(
    <DatabaseGate>
      <Text>Map</Text>
    </DatabaseGate>,
  );
  expect(screen.getByText('Map')).toBeTruthy();
});
