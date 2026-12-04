import { LEGAL_DOCS, type LegalDocId } from '@huntclub/shared';
import { router } from 'expo-router';
import { ScrollText } from 'lucide-react-native';

import { ListGroup, ListRow, ListRowIcon } from '../ui';
import { legalRoute } from './routes';

const DOCS = Object.keys(LEGAL_DOCS) as LegalDocId[];

/** Settings → About: Privacy and Terms, readable offline. */
export function AboutSection() {
  return (
    <ListGroup title="About">
      {DOCS.map((id) => (
        <ListRow
          key={id}
          leading={<ListRowIcon icon={ScrollText} />}
          title={LEGAL_DOCS[id].title}
          chevron
          onPress={() => router.push(legalRoute(id))}
        />
      ))}
    </ListGroup>
  );
}
