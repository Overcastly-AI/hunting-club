import { Text } from 'react-native';

import { makeUiStyles, uiText } from '../../theme';
import { SAFETY_NOTE } from '../wording';

/** The plain note in settings. The only place the app mentions 911. */
export function SafetyNote() {
  const styles = useStyles();
  return <Text style={styles.note}>{SAFETY_NOTE}</Text>;
}

const useStyles = makeUiStyles((ui) => ({
  note: { ...uiText('body'), color: ui.colors['muted-foreground'] },
}));
