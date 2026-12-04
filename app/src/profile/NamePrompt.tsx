import { useState } from 'react';
import { Text } from 'react-native';

import { useRadio } from '../radio/RadioProvider';
import { makeUiStyles, uiText } from '../theme';
import { nameCopy } from './copy';
import { NameForm } from './ProfileFields';
import { useProfile } from './ProfileProvider';
import { UserRound } from 'lucide-react-native';

import { ListGroup, ListRow, ListRowIcon, Sheet } from '../ui';

type SheetProps = {
  visible: boolean;
  onClose: () => void;
  /** "Skip for now" (and Close): the caller decides whether to remember it. */
  onSkip?: () => void;
};

/**
 * The name prompt as a sheet over the app: what the name is for, the name (the saved one,
 * else the linked radio's) and initials, Save name and, where the name can wait, Skip for now.
 * Saving writes the phone's profile; OwnerSync then puts it on the radio. No account, no
 * signal needed.
 */
export function NamePromptSheet({ visible, onClose, onSkip }: SheetProps) {
  const styles = useStyles();
  const { profile, save } = useProfile();
  const { radio } = useRadio();
  const dismiss = onSkip ?? onClose;
  return (
    <Sheet visible={visible} title={nameCopy.title} onClose={dismiss}>
      <Text style={styles.body}>{nameCopy.body}</Text>
      {/* Mounted only while open, so it starts from the latest profile and radio name. */}
      {visible ? (
        <NameForm
          initial={profile ?? null}
          radio={radio}
          onSave={(next) => void save(next).then(onClose)}
          {...(onSkip ? { onSkip } : {})}
        />
      ) : null}
    </Sheet>
  );
}

/**
 * The name prompt at the first check-in: shown once the hunter checks in with no name set
 * (skipped at first run), unless they skipped it here before. The check-in itself never waits
 * for it. Returns `offer` for the check-in to call, and the sheet to render.
 */
export function useNamePromptAtCheckIn() {
  const { profile, nameSkipped, skipName } = useProfile();
  const [open, setOpen] = useState(false);
  const offer = () => {
    if (profile === null && !nameSkipped) setOpen(true);
  };
  const sheet = (
    <NamePromptSheet
      visible={open}
      onClose={() => setOpen(false)}
      onSkip={() => void skipName().then(() => setOpen(false))}
    />
  );
  return { offer, sheet };
}

/**
 * Club tab → Your name: one row with who others see you as; it opens the name sheet to set or
 * change it.
 */
export function YourNameSection() {
  const { profile } = useProfile();
  const [open, setOpen] = useState(false);
  const detail = profile ? `${profile.displayName} (${profile.initials})` : nameCopy.section.notSet;
  return (
    <>
      <ListGroup>
        <ListRow
          leading={<ListRowIcon icon={UserRound} />}
          title={nameCopy.title}
          detail={detail}
          chevron
          accessibilityLabel={`${nameCopy.title}. ${detail}`}
          accessibilityHint={profile ? nameCopy.section.change : nameCopy.section.set}
          onPress={() => setOpen(true)}
        />
      </ListGroup>
      <NamePromptSheet visible={open} onClose={() => setOpen(false)} />
    </>
  );
}

const useStyles = makeUiStyles((ui) => ({
  body: { ...uiText('body'), color: ui.colors['muted-foreground'] },
}));
