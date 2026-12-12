import { APP_LABELS, LEGAL_DOCS, type LegalDocId } from '@huntclub/shared';
import { SHARE_APP } from '@huntclub/shared/shareLinks';
import { router } from 'expo-router';
import { ScrollText, Share2 } from 'lucide-react-native';

import { CrashRows } from '../crash/CrashRows';
import { ListGroup, ListRow, ListRowIcon } from '../ui';
import { FeedbackRow } from './FeedbackRow';
import { legalRoute } from './routes';
import { shareApp } from './shareApp';

const DOCS = Object.keys(LEGAL_DOCS) as LegalDocId[];

/**
 * Settings → About: Share Overcastly (the phone's share sheet, launch order B3), Privacy and Terms,
 * readable offline, Send feedback (the phone's mail app), then crash reports and the error log.
 * Every row works with no account.
 */
export function AboutSection() {
  return (
    <ListGroup title={APP_LABELS.about}>
      <ListRow
        leading={<ListRowIcon icon={Share2} />}
        title={SHARE_APP.action}
        detail={SHARE_APP.detail}
        accessibilityLabel={`${SHARE_APP.action}. ${SHARE_APP.detail}`}
        onPress={shareApp}
      />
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
