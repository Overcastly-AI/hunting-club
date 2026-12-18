import {
  DEFAULT_TEXT_SIZE_PREFERENCE,
  DEFAULT_THEME_PREFERENCE,
  resolveTheme,
  scaleUiText,
  textScaleFor,
  themes,
  uiThemes,
  type AppThemePreference,
  type TextSizePreference,
  type Theme,
  type ThemeName,
  type UiTheme,
} from '@huntclub/design';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { Appearance, useColorScheme, useWindowDimensions } from 'react-native';

import {
  loadTextSize,
  loadThemePreference,
  saveTextSize,
  saveThemePreference,
} from '../db/appState';
import type { SqlDatabase } from '../db/types';
import { systemSchemeOf } from './statusBar';

/** How text draws at the hunter's Text size choice (`textScaleFor` in @huntclub/design). */
export type TextScale = ReturnType<typeof textScaleFor>;

type ThemeContextValue = {
  name: ThemeName;
  theme: Theme;
  /** The theme's UiTheme with its type scaled to the Text size choice. */
  ui: UiTheme;
  textScale: TextScale;
  preference: AppThemePreference;
  setPreference: (preference: AppThemePreference) => Promise<void>;
  textSize: TextSizePreference;
  setTextSize: (size: TextSizePreference) => Promise<void>;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

/**
 * Outside a ThemeProvider (component tests) screens draw in the dark theme, the
 * app's default look, at the phone's own text size.
 */
const FALLBACK_NAME: ThemeName = 'dark';

/** The current theme (colours from @huntclub/design `themes`). */
export function useTheme(): Theme {
  return useContext(ThemeContext)?.theme ?? themes[FALLBACK_NAME];
}

/** The current theme's name: dark, light or red (red light). */
export function useThemeName(): ThemeName {
  return useContext(ThemeContext)?.name ?? FALLBACK_NAME;
}

/** The current UiTheme, its type at the hunter's Text size. */
export function useUiTheme(): UiTheme {
  return useContext(ThemeContext)?.ui ?? uiThemes[FALLBACK_NAME];
}

/**
 * How text draws now: `scale` for layout that sizes itself to text (map labels, the tab bar),
 * `maxMultiplier` for a Text that stops at 200% (`maxFontSizeMultiplier`).
 */
export function useTextScale(): TextScale {
  const fromProvider = useContext(ThemeContext)?.textScale;
  const { fontScale } = useWindowDimensions();
  return useMemo(
    () => fromProvider ?? textScaleFor(DEFAULT_TEXT_SIZE_PREFERENCE, fontScale),
    [fromProvider, fontScale],
  );
}

/** The hunter's theme choice and a way to change it (Settings → Theme). */
export function useThemePreference(): Pick<ThemeContextValue, 'preference' | 'setPreference'> {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useThemePreference must be used inside <ThemeProvider>');
  return value;
}

/** The hunter's Text size choice and a way to change it (Settings → Text size). */
export function useTextSizePreference(): Pick<ThemeContextValue, 'textSize' | 'setTextSize'> {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useTextSizePreference must be used inside <ThemeProvider>');
  return value;
}

/** One UiTheme per theme and text factor, so styles built from it are built once (makeUiStyles). */
const scaledThemes = new Map<string, UiTheme>();
function scaledUiTheme(name: ThemeName, factor: number): UiTheme {
  const key = `${name}:${factor}`;
  let ui = scaledThemes.get(key);
  if (!ui) {
    ui = scaleUiText(uiThemes[name], factor);
    scaledThemes.set(key, ui);
  }
  return ui;
}

type Saved = { preference: AppThemePreference; textSize: TextSizePreference };

/**
 * The theme and text size choices saved on the phone, loaded once from `db` (`loaded`, even when
 * loading failed: the defaults then), and the setters that save a new choice.
 */
function useSavedChoices(db: SqlDatabase) {
  const [saved, setSaved] = useState<Partial<Saved>>({});
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let current = true;
    const settle = (from: Saved) => {
      if (!current) return;
      // A choice made while loading wins over the saved one.
      setSaved((chosen) => ({ ...from, ...chosen }));
      setLoaded(true);
    };
    Promise.all([loadThemePreference(db), loadTextSize(db)]).then(
      ([preference, textSize]) => settle({ preference, textSize }),
      () =>
        settle({ preference: DEFAULT_THEME_PREFERENCE, textSize: DEFAULT_TEXT_SIZE_PREFERENCE }),
    );
    return () => {
      current = false;
    };
  }, [db]);
  const setPreference = useCallback(
    async (preference: AppThemePreference) => {
      setSaved((now) => ({ ...now, preference }));
      await saveThemePreference(db, preference);
    },
    [db],
  );
  const setTextSize = useCallback(
    async (textSize: TextSizePreference) => {
      setSaved((now) => ({ ...now, textSize }));
      await saveTextSize(db, textSize);
    },
    [db],
  );
  return { saved, loaded, setPreference, setTextSize };
}

/**
 * Loads the saved theme and text size choices from the phone's database, follows the phone's
 * appearance when the theme is "System" and the phone's text size when the text size is, and
 * gives every screen the resulting theme. Renders nothing until the choices are loaded, so the
 * app never flashes the wrong theme or size.
 */
export function ThemeProvider({ db, children }: { db: SqlDatabase; children: ReactNode }) {
  const systemScheme = useColorScheme();
  const { fontScale } = useWindowDimensions();
  const { saved, loaded, setPreference, setTextSize } = useSavedChoices(db);
  const { preference = DEFAULT_THEME_PREFERENCE, textSize = DEFAULT_TEXT_SIZE_PREFERENCE } = saved;
  const ready = loaded || (saved.preference !== undefined && saved.textSize !== undefined);
  const value = useMemo<ThemeContextValue | null>(() => {
    if (!ready) return null;
    const name = resolveTheme(preference, systemScheme);
    const textScale = textScaleFor(textSize, fontScale);
    return {
      name,
      theme: themes[name],
      ui: scaledUiTheme(name, textScale.factor),
      textScale,
      preference,
      setPreference,
      textSize,
      setTextSize,
    };
  }, [ready, preference, textSize, systemScheme, fontScale, setPreference, setTextSize]);
  useSystemScheme(value?.name);
  if (!value) return null;
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/**
 * Tells the phone which appearance to draw its own parts in for theme `name` (systemSchemeOf):
 * the one place the app sets it. Red light asks for dark, so the keyboard and the phone's menus
 * give off no white light; any other theme hands the phone back its own setting, which System
 * follows (useColorScheme then reports the phone's setting again).
 */
function useSystemScheme(name: ThemeName | undefined) {
  const scheme = name ? systemSchemeOf(name) : undefined;
  useEffect(() => {
    if (scheme) Appearance.setColorScheme(scheme);
  }, [scheme]);
}

/**
 * Draws `children` in another theme at the same Text size: what is drawn on a map in its style's
 * theme (the stands' and hunters' plates, your dot: Red light's reds on a daylight phone), as the
 * web's map ground does under its `data-theme` (UI Director's review, 2026-12-11).
 */
export function ThemeOverride({ name, children }: { name: ThemeName; children: ReactNode }) {
  const outer = useContext(ThemeContext);
  const { fontScale } = useWindowDimensions();
  const value = useMemo<ThemeContextValue>(() => {
    const textScale = outer?.textScale ?? textScaleFor(DEFAULT_TEXT_SIZE_PREFERENCE, fontScale);
    const base = outer ?? {
      preference: DEFAULT_THEME_PREFERENCE,
      setPreference: async () => {},
      textSize: DEFAULT_TEXT_SIZE_PREFERENCE,
      setTextSize: async () => {},
    };
    return {
      ...base,
      name,
      theme: themes[name],
      ui: scaledUiTheme(name, textScale.factor),
      textScale,
    };
  }, [outer, name, fontScale]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
