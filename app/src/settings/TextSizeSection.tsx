import { Text } from 'react-native';

import {
  makeUiStyles,
  TEXT_SIZE_LABEL,
  TEXT_SIZE_PREFERENCES,
  textSizeChoiceLabel,
  uiText,
  useTextSizePreference,
} from '../theme';
import { ListGroup, ListGroupBody, RadioGroup, RadioGroupItem } from '../ui';
import { settingsCopy } from './copy';

/**
 * Settings → Text size: the phone's own size, or the app's from 100% to 200%. A hunter's map
 * label under the choices shows the size picked. Saved on this phone.
 */
export function TextSizeSection() {
  const styles = useStyles();
  const { textSize, setTextSize } = useTextSizePreference();
  return (
    <ListGroup title={TEXT_SIZE_LABEL}>
      <ListGroupBody>
        <Text style={styles.detail}>{settingsCopy.textSize.detail}</Text>
        <RadioGroup value={textSize} onValueChange={(next) => void setTextSize(next)}>
          {TEXT_SIZE_PREFERENCES.map((option) => (
            <RadioGroupItem key={option} value={option} label={textSizeChoiceLabel(option)} />
          ))}
        </RadioGroup>
        <Text style={styles.sample}>{settingsCopy.textSize.sample}</Text>
      </ListGroupBody>
    </ListGroup>
  );
}

const useStyles = makeUiStyles((ui) => ({
  detail: { ...uiText('body'), color: ui.colors['muted-foreground'] },
  sample: { ...uiText('title'), color: ui.colors.foreground },
}));
