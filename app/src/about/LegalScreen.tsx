import { LEGAL_DRAFT_NOTICE, type LegalDoc } from '@huntclub/shared';
import { ArrowLeft, FilePen } from 'lucide-react-native';
import { Text, View } from 'react-native';

import { Screen } from '../components/Screen';
import { makeUiStyles, spacing, uiText } from '../theme';
import { Badge, Button } from '../ui';

type Props = { doc: LegalDoc; onDone: () => void };

/**
 * Privacy or Terms, from the shared copy (@huntclub/shared legal): the same words as the
 * web page. Bundled in the app, so it opens with no signal.
 */
export function LegalScreen({ doc, onDone }: Props) {
  const styles = useStyles();
  return (
    <Screen title={doc.title} description={doc.intro}>
      <Badge variant="warning" icon={FilePen} label={LEGAL_DRAFT_NOTICE} />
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
}));
