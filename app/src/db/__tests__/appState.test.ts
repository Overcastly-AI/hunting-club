import { createTestDatabase } from '../../test-utils/nodeSqlite';
import {
  loadLastKnownPlace,
  loadNameSkippedAt,
  loadOnboardedAt,
  loadProfile,
  loadTextSize,
  loadThemePreference,
  markNameSkipped,
  markOnboarded,
  saveLastKnownPlace,
  saveProfile,
  saveTextSize,
  saveThemePreference,
} from '../appState';
import { migrate } from '../migrate';
import { migrations } from '../migrations';

describe('app state', () => {
  it('keeps one last place for the phone, replaced by each new one', async () => {
    const db = createTestDatabase();
    await migrate(db, migrations);
    expect(await loadLastKnownPlace(db)).toBeNull();

    await saveLastKnownPlace(db, { lat: 46.36, lon: -94.2 });
    await saveLastKnownPlace(db, { lat: 46.37, lon: -94.21 });
    expect(await loadLastKnownPlace(db)).toEqual({ lat: 46.37, lon: -94.21 });
  });

  it('starts not onboarded and remembers when onboarding finished', async () => {
    const db = createTestDatabase();
    await migrate(db, migrations);
    expect(await loadOnboardedAt(db)).toBeNull();

    await markOnboarded(db, 1_234);
    expect(await loadOnboardedAt(db)).toBe(1_234);
  });

  it('stores the hunter’s name and initials', async () => {
    const db = createTestDatabase();
    await migrate(db, migrations);
    expect(await loadProfile(db)).toBeNull();

    await saveProfile(db, { displayName: 'Jake Smith', initials: 'JS' });
    expect(await loadProfile(db)).toEqual({ displayName: 'Jake Smith', initials: 'JS' });
  });

  it('remembers when the hunter skipped the name prompt', async () => {
    const db = createTestDatabase();
    await migrate(db, migrations);
    expect(await loadNameSkippedAt(db)).toBeNull();

    await markNameSkipped(db, 5_678);
    expect(await loadNameSkippedAt(db)).toBe(5_678);
  });

  it('starts on the System theme and remembers the hunter’s choice', async () => {
    const db = createTestDatabase();
    await migrate(db, migrations);
    expect(await loadThemePreference(db)).toBe('system');

    await saveThemePreference(db, 'light');
    expect(await loadThemePreference(db)).toBe('light');
  });
});

describe('app state', () => {
  it('remembers red light', async () => {
    const db = createTestDatabase();
    await migrate(db, migrations);
    await saveThemePreference(db, 'red');
    expect(await loadThemePreference(db)).toBe('red');
  });

  it('follows the phone’s text size until the hunter picks one, and remembers it', async () => {
    const db = createTestDatabase();
    await migrate(db, migrations);
    expect(await loadTextSize(db)).toBe('phone');

    await saveTextSize(db, '200');
    expect(await loadTextSize(db)).toBe('200');
    await expect(db.runAsync("UPDATE app_state SET text_size = '300'")).rejects.toThrow(/CHECK/);
  });

  it('keeps everything a phone had saved when red light and text size arrive', async () => {
    const db = createTestDatabase();
    await migrate(db, migrations.slice(0, 21));
    await markOnboarded(db, 1_234);
    await saveProfile(db, { displayName: 'Jake Smith', initials: 'JS' });
    await markNameSkipped(db, 5_678);
    await saveThemePreference(db, 'light');

    await migrate(db, migrations);
    expect(await loadOnboardedAt(db)).toBe(1_234);
    expect(await loadProfile(db)).toEqual({ displayName: 'Jake Smith', initials: 'JS' });
    expect(await loadNameSkippedAt(db)).toBe(5_678);
    expect(await loadThemePreference(db)).toBe('light');
    expect(await loadTextSize(db)).toBe('phone');
  });

  it('refuses a theme that is not System, Dark, Light or Red light', async () => {
    const db = createTestDatabase();
    await migrate(db, migrations);
    await expect(db.runAsync("UPDATE app_state SET theme_preference = 'sepia'")).rejects.toThrow(
      /CHECK/,
    );
  });
});
