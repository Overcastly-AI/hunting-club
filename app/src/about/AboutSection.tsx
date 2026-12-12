import { APP_LABELS, LEGAL_DOCS, type LegalDocId } from '@huntclub/shared';
import { router } from 'expo-router';
import { ScrollText } from 'lucide-react-native';

import { CrashRows } from '../crash/CrashRows';
import { ListGroup, ListRow, ListRowIcon } from '../ui';
import { FeedbackRow } from './FeedbackRow';
import { legalRoute } from './routes';

const DOCS = Object.keys(LEGAL_DOCS) as LegalDocId[];

/**
 * Settings → About: Privacy and Terms, readable offline, Send feedback (the phone's mail app),
 * then crash reports and the error log. Every row works with no account.
 */
export function AboutSection() {
  return (
    <ListGroup title={APP_LABELS.about}>
      {DOCS.map((id) => (
        <ListRow
          key={id}
          leading={<ListRowIcon icon={ScrollText} />}
          title={LEGAL_DOCS[id].title}
          chevron
          onPress={() => router.push(legalRoute(id))}
        />
      ))}
      <FeedbackRow />
      <CrashRows />
    </ListGroup>
  );
}
