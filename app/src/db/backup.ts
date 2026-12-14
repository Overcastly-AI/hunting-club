import { excludeFromBackup } from '../../modules/phone-settings';

/**
 * Keeps the app's database (chat, check-ins, the roster) off iOS's iCloud and computer backups:
 * expo-sqlite keeps it in Documents/SQLite, which iOS backs up unless the folder says not to.
 * The flag goes on the database's folder, so its WAL files are covered too. Android needs nothing
 * here: the app turns Google backup off (android.allowBackup in app.config.ts), so both platforms
 * keep it on the phone only. Run each time the database opens: cheap, and it covers a new folder.
 * Returns what iOS said (null where it does not apply, or with no file: the web, tests).
 */
export function keepDatabaseOffBackup(databasePath: string | undefined): boolean | null {
  const path = databasePath?.replace(/^file:\/\//, '');
  const folder = path?.slice(0, path.lastIndexOf('/'));
  return folder ? excludeFromBackup(folder) : null;
}
