import { LEGAL_DOCS, sentenceDocs, sentenceText, type LegalSentence } from '@huntclub/shared';
import { router } from 'expo-router';
import { Text, View } from 'react-native';

import { makeUiStyles, spacing, uiText } from '../theme';
import { Button } from '../ui';
import { legalRoute } from './routes';

/**
 * A shared sentence that names the Terms and the Privacy Policy (sign-in), then each document as
 * a link button with the full 48 px hit area: inline links in a line of text can't have one.
 * They open the bundled LegalScreen, so they read the same with no signal, on iOS and Android.
 */
export function LegalAgreement({ sentence }: { sentence: LegalSentence }) {
  const styles = useStyles();
  return (
    <View style={styles.box}>
      <Text style={styles.text}>{sentenceText(sentence)}</Text>
      <View style={styles.links}>
        {sentenceDocs(sentence).map((id) => (
          <Button
            key={id}
            variant="link"
            label={LEGAL_DOCS[id].title}
            onPress={() => router.push(legalRoute(id))}
          />
        ))}
      </View>
    </View>
  );
}

const useStyles = makeUiStyles((ui) => ({
  box: { gap: spacing.xs },
  text: { ...uiText('body'), color: ui.colors['muted-foreground'] },
  links: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md },
}));
