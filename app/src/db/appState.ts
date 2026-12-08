import {
  DEFAULT_TEXT_SIZE_PREFERENCE,
  DEFAULT_THEME_PREFERENCE,
  type AppThemePreference,
  type TextSizePreference,
} from '@huntclub/design';
import type { LatLon } from '@huntclub/mesh';
import type { MemberJoin } from '@huntclub/shared';

import type { SqlDatabase } from './types';

/** When this phone finished onboarding (ms since epoch), or null if it hasn't. */
export async function loadOnboardedAt(db: SqlDatabase): Promise<number | null> {
  const row = await db.getFirstAsync<{ onboarded_at: number | null }>(
    'SELECT onboarded_at FROM app_state WHERE id = 1',
  );
  return row?.onboarded_at ?? null;
}

export async function markOnboarded(db: SqlDatabase, at: number): Promise<void> {
  await db.runAsync('UPDATE app_state SET onboarded_at = ? WHERE id = 1', at);
}

/** The hunter's own name and initials, as entered in onboarding or the name prompt. */
export type MyProfile = Pick<MemberJoin, 'displayName' | 'initials'>;

export async function loadProfile(db: SqlDatabase): Promise<MyProfile | null> {
  const row = await db.getFirstAsync<{ display_name: string | null; initials: string | null }>(
    'SELECT display_name, initials FROM app_state WHERE id = 1',
  );
  return row?.display_name && row.initials
    ? { displayName: row.display_name, initials: row.initials }
    : null;
}

export async function saveProfile(db: SqlDatabase, profile: MyProfile): Promise<void> {
  await db.runAsync(
    'UPDATE app_state SET display_name = ?, initials = ? WHERE id = 1',
    profile.displayName,
    profile.initials,
  );
}

/** When the hunter skipped the name prompt at check-in (ms since epoch), or null. */
export async function loadNameSkippedAt(db: SqlDatabase): Promise<number | null> {
  const row = await db.getFirstAsync<{ name_skipped_at: number | null }>(
    'SELECT name_skipped_at FROM app_state WHERE id = 1',
  );
  return row?.name_skipped_at ?? null;
}

export async function markNameSkipped(db: SqlDatabase, at: number): Promise<void> {
  await db.runAsync('UPDATE app_state SET name_skipped_at = ? WHERE id = 1', at);
}

/** System (follow the phone), Dark, Light or Red light, as the hunter chose it in Settings. */
export async function loadThemePreference(db: SqlDatabase): Promise<AppThemePreference> {
  const row = await db.getFirstAsync<{ theme_preference: AppThemePreference }>(
    'SELECT theme_preference FROM app_state WHERE id = 1',
  );
  return row?.theme_preference ?? DEFAULT_THEME_PREFERENCE;
}

export async function saveThemePreference(
  db: SqlDatabase,
  preference: AppThemePreference,
): Promise<void> {
  await db.runAsync('UPDATE app_state SET theme_preference = ? WHERE id = 1', preference);
}

/** The phone's own text size, or the app's own from 100% to 200%, as chosen in Settings. */
export async function loadTextSize(db: SqlDatabase): Promise<TextSizePreference> {
  const row = await db.getFirstAsync<{ text_size: TextSizePreference }>(
    'SELECT text_size FROM app_state WHERE id = 1',
  );
  return row?.text_size ?? DEFAULT_TEXT_SIZE_PREFERENCE;
}

export async function saveTextSize(db: SqlDatabase, size: TextSizePreference): Promise<void> {
  await db.runAsync('UPDATE app_state SET text_size = ? WHERE id = 1', size);
}

/** Where this phone last had a fix (rounded, `roundLastKnown`), or null with none yet. */
export async function loadLastKnownPlace(db: SqlDatabase): Promise<LatLon | null> {
  const row = await db.getFirstAsync<{
    last_known_lat: number | null;
    last_known_lon: number | null;
  }>('SELECT last_known_lat, last_known_lon FROM app_state WHERE id = 1');
  return row?.last_known_lat != null && row.last_known_lon != null
    ? { lat: row.last_known_lat, lon: row.last_known_lon }
    : null;
}

export async function saveLastKnownPlace(db: SqlDatabase, at: LatLon): Promise<void> {
  await db.runAsync(
    'UPDATE app_state SET last_known_lat = ?, last_known_lon = ? WHERE id = 1',
    at.lat,
    at.lon,
  );
}
