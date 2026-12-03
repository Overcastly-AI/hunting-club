import { THEME_PREFERENCE_LABELS, THEME_PREFERENCES, type ThemePreference } from '@huntclub/design';
import { Monitor, Moon, Sun, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { applyThemePreference, readThemePreference } from './preference';

const ICONS: Record<ThemePreference, LucideIcon> = { system: Monitor, dark: Moon, light: Sun };

/** System / Dark / Light, each with its word and icon (every theme control offers these). */
export const THEME_OPTIONS: readonly { value: ThemePreference; label: string; icon: LucideIcon }[] =
  THEME_PREFERENCES.map((value) => ({
    value,
    label: THEME_PREFERENCE_LABELS[value],
    icon: ICONS[value],
  }));

/** The reader's theme choice, and a setter that applies it at once and keeps it in this browser. */
export function useThemePreference(): [ThemePreference, (next: ThemePreference) => void] {
  const [preference, setPreference] = useState(readThemePreference);
  return [
    preference,
    (next) => {
      applyThemePreference(next);
      setPreference(next);
    },
  ];
}
