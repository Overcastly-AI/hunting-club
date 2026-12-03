import { LEGAL_DOCS, type LegalDocId } from '@huntclub/shared';
import { router } from 'expo-router';
import { ScrollText } from 'lucide-react-native';

import { Button, Card, CardContent, CardHeader, CardTitle } from '../ui';
import { legalRoute } from './routes';

const DOCS = Object.keys(LEGAL_DOCS) as LegalDocId[];

/** Settings → About: Privacy and Terms, readable offline. */
export function AboutSection() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>About</CardTitle>
      </CardHeader>
      <CardContent>
        {DOCS.map((id) => (
          <Button
            key={id}
            variant="outline"
            icon={ScrollText}
            label={LEGAL_DOCS[id].title}
            onPress={() => router.push(legalRoute(id))}
          />
        ))}
      </CardContent>
    </Card>
  );
}
