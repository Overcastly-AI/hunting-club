import { Text } from 'react-native';

import {
  makeUiStyles,
  THEME_LABEL,
  THEME_PREFERENCE_LABELS,
  THEME_PREFERENCES,
  uiText,
  useThemePreference,
} from '../theme';
import { ListGroup, ListGroupBody, Tabs, TabsList, TabsTrigger } from '../ui';

/** Settings → Theme: follow the phone, or always dark or light. Saved on this phone. */
export function ThemeSection() {
  const styles = useStyles();
  const { preference, setPreference } = useThemePreference();
  return (
    <ListGroup title={THEME_LABEL}>
      <ListGroupBody>
        <Tabs value={preference} onValueChange={(next) => void setPreference(next)}>
          <TabsList style={styles.stretch}>
            {THEME_PREFERENCES.map((option) => (
              <TabsTrigger key={option} value={option} label={THEME_PREFERENCE_LABELS[option]} />
            ))}
          </TabsList>
        </Tabs>
        <Text style={styles.detail}>System follows your phone’s light or dark setting.</Text>
      </ListGroupBody>
    </ListGroup>
  );
}

const useStyles = makeUiStyles((ui) => ({
  stretch: { alignSelf: 'stretch' },
  detail: { ...uiText('body'), color: ui.colors['muted-foreground'] },
}));
