import { isLegalDocId, LEGAL_DOCS } from '@huntclub/shared';
import { Redirect, useLocalSearchParams } from 'expo-router';

import { LegalScreen } from '../../about/LegalScreen';
import { goBackOr } from '../../navigation/goBack';

export default function LegalRoute() {
  const { doc } = useLocalSearchParams<{ doc: string }>();
  if (!isLegalDocId(doc)) return <Redirect href="/" />;
  return <LegalScreen doc={LEGAL_DOCS[doc]} onDone={() => goBackOr('/')} />;
}
