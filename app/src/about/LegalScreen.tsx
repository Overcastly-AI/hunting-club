import { effectiveLine, type LegalDoc } from '@huntclub/shared';
import { ArrowLeft } from 'lucide-react-native';
import { Text, View } from 'react-native';

import { Screen } from '../components/Screen';
import { makeUiStyles, spacing, uiText } from '../theme';
import { Button } from '../ui';

type Props = { doc: LegalDoc; onDone: () => void };

/**
 * Privacy or Terms, from the shared copy (@huntclub/shared legal): the same words as the
 * web page, under the version and effective date. Bundled in the app, so it opens with no signal.
 */
export function LegalScreen({ doc, onDone }: Props) {
  const styles = useStyles();
  return (
    <Screen title={doc.title} description={doc.intro}>
      <Text style={styles.effective}>{effectiveLine(doc)}</Text>
      {doc.sections.map((section) => (
        <View key={section.heading} style={styles.section}>
          <Text accessibilityRole="header" style={styles.heading}>
            {section.heading}
          </Text>
          {section.paragraphs.map((text) => (
            <Text key={text} style={styles.body}>
              {text}
            </Text>
          ))}
        </View>
      ))}
      <Button variant="outline" icon={ArrowLeft} label="Back" onPress={onDone} />
    </Screen>
  );
}

const useStyles = makeUiStyles((ui) => ({
  section: { gap: spacing.sm, marginTop: spacing.sm },
  heading: { ...uiText('title'), color: ui.colors.foreground },
  body: { ...uiText('body'), color: ui.colors['muted-foreground'] },
  effective: { ...uiText('label'), color: ui.colors['muted-foreground'] },
}));
