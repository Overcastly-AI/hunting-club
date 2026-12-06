import {
  APP_THEME_PREFERENCES,
  THEME_LABEL,
  THEME_PREFERENCE_LABELS,
  useThemePreference,
} from '../theme';
import { ListGroup, ListGroupBody, RadioGroup, RadioGroupItem } from '../ui';
import { settingsCopy } from './copy';

/**
 * Settings → Theme: follow the phone, or always dark, light or red light (deep red on black
 * before dawn). One row each, so the choices stay whole at 200% text. Saved on this phone.
 */
export function ThemeSection() {
  const { preference, setPreference } = useThemePreference();
  const details: Partial<Record<string, string>> = settingsCopy.theme.detail;
  return (
    <ListGroup title={THEME_LABEL}>
      <ListGroupBody>
        <RadioGroup value={preference} onValueChange={(next) => void setPreference(next)}>
          {APP_THEME_PREFERENCES.map((option) => (
            <RadioGroupItem
              key={option}
              value={option}
              label={THEME_PREFERENCE_LABELS[option]}
              {...(details[option] ? { detail: details[option] } : {})}
            />
          ))}
        </RadioGroup>
      </ListGroupBody>
    </ListGroup>
  );
}
