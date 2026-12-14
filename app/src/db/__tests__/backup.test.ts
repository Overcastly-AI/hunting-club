// The database stays off phone backups on both platforms: Android by android.allowBackup
// (appConfig.node.test.ts), iOS by flagging expo-sqlite's folder at startup.
import { excludeFromBackup } from '../../../modules/phone-settings';
import { resetPhoneSettings } from '../../test-utils/fakePhoneSettings';
import { keepDatabaseOffBackup } from '../backup';

const SQLITE_FOLDER = '/var/mobile/Containers/Data/Application/A1/Documents/SQLite';
const DATABASE = `${SQLITE_FOLDER}/huntclub.db`;

jest.mock(
  '../../../modules/phone-settings',
  () => jest.requireActual('../../test-utils/fakePhoneSettings').fakePhoneSettingsModule,
);

beforeEach(resetPhoneSettings);

it("flags the database's folder off iCloud backup, WAL files and all (iOS)", () => {
  jest.mocked(excludeFromBackup).mockReturnValue(true);
  expect(keepDatabaseOffBackup(DATABASE)).toBe(true);
  expect(excludeFromBackup).toHaveBeenCalledWith(SQLITE_FOLDER);
});

it('takes a file URI as the plain path iOS flags', () => {
  keepDatabaseOffBackup(`file://${DATABASE}`);
  expect(excludeFromBackup).toHaveBeenCalledWith(SQLITE_FOLDER);
});

it('does nothing where the module has no such call (Android: Google backup is off instead)', () => {
  expect(keepDatabaseOffBackup(DATABASE)).toBeNull();
});

it('does nothing without a database file (the web, tests)', () => {
  expect(keepDatabaseOffBackup(undefined)).toBeNull();
  expect(excludeFromBackup).not.toHaveBeenCalled();
});
