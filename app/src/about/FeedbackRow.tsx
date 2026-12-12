import { APP_LABELS } from '@huntclub/shared';
import { FEEDBACK_EMAIL } from '@huntclub/shared/app';
import { Copy, Mail } from 'lucide-react-native';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { makeUiStyles, spacing, uiText } from '../theme';
import { Alert, Button, ListRow, ListRowIcon, Sheet } from '../ui';
import { copyText } from './copyText';
import { openFeedbackMail } from './feedback';

/** Every word of Send feedback, in one place. */
export const feedbackCopy = {
  title: APP_LABELS.sendFeedback,
  detail: `Email ${FEEDBACK_EMAIL.to}`,
  noMail: {
    title: 'No mail app on this phone',
    description: 'Copy our address and write to us from any mail app or computer.',
    copy: 'Copy address',
    copied: 'Address copied',
    /** Where the phone cannot copy: the address stays on screen to write down. */
    cannotCopy: 'This phone could not copy it. Write the address down instead.',
  },
} as const;

/**
 * Club tab → About → Send feedback, for every hunter (no account, no network): a new email to us
 * in the phone's mail app, its subject and body template naming the app, version and build
 * (./feedback). With no mail app, a sheet offers the address to copy and says once it is copied.
 */
export function FeedbackRow() {
  const [noMail, setNoMail] = useState(false);
  const open = async () => setNoMail(!(await openFeedbackMail()));
  return (
    <>
      <ListRow
        leading={<ListRowIcon icon={Mail} />}
        title={feedbackCopy.title}
        detail={feedbackCopy.detail}
        accessibilityLabel={`${feedbackCopy.title}. ${feedbackCopy.detail}`}
        onPress={() => void open()}
      />
      <NoMailSheet visible={noMail} onClose={() => setNoMail(false)} />
    </>
  );
}

/** No mail app: the address, large and selectable, and Copy address with its confirmation. */
function NoMailSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const styles = useStyles();
  const [copied, setCopied] = useState<boolean | null>(null);
  const close = () => {
    setCopied(null);
    onClose();
  };
  const words = feedbackCopy.noMail;
  return (
    <Sheet
      visible={visible}
      title={words.title}
      description={words.description}
      onClose={close}
      footer={
        <Button
          variant="default"
          icon={Copy}
          label={words.copy}
          onPress={() => void copyText(FEEDBACK_EMAIL.to).then(setCopied)}
        />
      }
    >
      <View style={styles.body}>
        <Text selectable style={styles.address}>
          {FEEDBACK_EMAIL.to}
        </Text>
        {copied === null ? null : (
          <Alert variant={copied ? 'success' : 'warning'} live>
            {copied ? words.copied : words.cannotCopy}
          </Alert>
        )}
      </View>
    </Sheet>
  );
}

const useStyles = makeUiStyles((ui) => ({
  body: { gap: spacing[3] },
  address: { ...uiText('title'), color: ui.colors.foreground },
}));
