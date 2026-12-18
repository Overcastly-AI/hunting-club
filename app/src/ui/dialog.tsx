import { UI_BORDER_WIDTH } from '@huntclub/design';
import { useRef, useSyncExternalStore, type RefObject } from 'react';
import { AccessibilityInfo, Modal, ScrollView, Text, View, type HostInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { makeUiStyles, spacing, uiText } from '../theme';
import { Button } from './button';
import type { ButtonVariant } from './button';
import { EDGE_TO_EDGE_MODAL } from './modal';
import { dialogs, dismissButton, type DialogButtonRole, type DialogRequest } from './dialogs';

/** The widest a dialog's card gets (a tablet, the clubhouse board on its side). */
const DIALOG_MAX_WIDTH = 420;

/** Each button's look: the way out outlined, a give-up in the destructive colour. */
const VARIANT: Record<DialogButtonRole, ButtonVariant> = {
  default: 'default',
  cancel: 'outline',
  destructive: 'destructive',
};

/**
 * Draws the dialog queue (dialogs.ts) in the app's theme: a card on the scrim, its title, its
 * words and its buttons stacked full width, the action first and the way out last (at 200 % text
 * on a small phone every button stays whole, and the card scrolls). Mounted once, under the
 * ThemeProvider (app/_layout.tsx). The card is modal for screen readers and the title takes
 * their focus when it shows; Android's back button and VoiceOver's escape press the way out.
 * Edge to edge on Android (EDGE_TO_EDGE_MODAL), padded by the safe area insets.
 */
export function DialogHost() {
  const request = useSyncExternalStore(dialogs.subscribe, dialogs.current);
  const title = useRef<HostInstance>(null);
  const dismiss = () => {
    if (request) dialogs.answer(request.id, dismissButton(request.buttons));
  };
  return (
    <Modal
      visible={request !== undefined}
      transparent
      animationType="fade"
      {...EDGE_TO_EDGE_MODAL}
      onRequestClose={dismiss}
      onShow={() => {
        if (title.current) AccessibilityInfo.sendAccessibilityEvent(title.current, 'focus');
      }}
    >
      {request ? <DialogCard request={request} titleRef={title} onEscape={dismiss} /> : null}
    </Modal>
  );
}

function DialogCard({
  request,
  titleRef,
  onEscape,
}: {
  request: DialogRequest;
  titleRef: RefObject<HostInstance | null>;
  onEscape: () => void;
}) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  // The action first, the way out last.
  const buttons = [...request.buttons].sort(
    (a, b) => Number(a.role === 'cancel') - Number(b.role === 'cancel'),
  );
  return (
    <ScrollView
      style={styles.scrim}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: insets.top + spacing.md,
          paddingBottom: insets.bottom + spacing.md,
        },
      ]}
    >
      <View
        accessibilityViewIsModal
        onAccessibilityEscape={onEscape}
        testID="dialog"
        style={styles.card}
      >
        <Text ref={titleRef} accessibilityRole="header" style={styles.title}>
          {request.title}
        </Text>
        {request.body ? <Text style={styles.body}>{request.body}</Text> : null}
        <View style={styles.actions}>
          {buttons.map((button) => (
            <Button
              key={button.text}
              label={button.text}
              variant={VARIANT[button.role ?? 'default']}
              onPress={() => dialogs.answer(request.id, button)}
            />
          ))}
        </View>
      </View>
    </ScrollView>
  );
}

const useStyles = makeUiStyles((ui) => ({
  scrim: { flex: 1, backgroundColor: ui.colors.scrim },
  // Grows to the screen and centres the card when it fits; scrolls when it doesn't.
  content: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: spacing.md },
  card: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: DIALOG_MAX_WIDTH,
    backgroundColor: ui.colors.card,
    borderWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors.border,
    borderRadius: ui.radius.xl,
    boxShadow: ui.effects['ui-shadow-lg'],
    padding: spacing.lg,
    gap: spacing.md,
  },
  title: { ...uiText('sheetTitle'), color: ui.colors['card-foreground'] },
  body: { ...uiText('body'), color: ui.colors['card-foreground'] },
  actions: { gap: spacing.sm },
}));
