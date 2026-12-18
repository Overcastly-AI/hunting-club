import { UI_RING } from '@huntclub/design';
import type { ReactNode } from 'react';
import { Modal, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAnnounce } from '../../components/announce';
import { makeUiStyles, spacing, uiText } from '../../theme';
import { DialogSlot } from '../../ui/dialog';
import { EDGE_TO_EDGE_MODAL } from '../../ui/modal';
import { StatusBarBand } from '../../ui/statusBarBand';

type Props = {
  visible: boolean;
  /** Which alert this is (an IncomingAlert's `key`): it is announced once, when it first shows. */
  announceKey: string;
  title: string;
  detail: string;
  /**
   * What its Close does, for VoiceOver's escape gesture; none where there is no Close ("Still
   * out?"). Android's back button never puts an alert away (only an answer or Close does).
   */
  onEscape?: () => void;
  children: ReactNode;
};

/**
 * Full-screen alert for safety events. Gold, not red, and announced to screen readers once per
 * alert (`announceKey`), not again each time its words change (a distance as either hunter
 * moves). It scrolls: at 200 % text on a small phone every answer stays reachable, and when it
 * fits it sits in the middle of the screen. Edge to edge on Android (EDGE_TO_EDGE_MODAL), kept
 * clear of the bars by its SafeAreaView.
 */
export function AlertScreen({ visible, announceKey, title, detail, onEscape, children }: Props) {
  const styles = useStyles();
  useAnnounce(visible ? `${title}. ${detail}` : undefined, {
    withoutLiveRegion: true,
    once: visible ? announceKey : undefined,
  });

  return (
    <Modal
      {...EDGE_TO_EDGE_MODAL}
      visible={visible}
      animationType="fade"
      onRequestClose={() => undefined}
    >
      <SafeAreaView style={styles.screen}>
        <ScrollView contentContainerStyle={styles.content}>
          <View accessibilityViewIsModal onAccessibilityEscape={onEscape} style={styles.card}>
            <Text accessibilityRole="header" style={styles.title}>
              {title}
            </Text>
            <Text style={styles.detail}>{detail}</Text>
            <View style={styles.actions}>{children}</View>
          </View>
        </ScrollView>
      </SafeAreaView>
      <StatusBarBand />
      <DialogSlot />
    </Modal>
  );
}

const useStyles = makeUiStyles((ui) => ({
  screen: { flex: 1, backgroundColor: ui.colors.card },
  // Grows to the screen and centres the card when it fits; scrolls when it doesn't.
  content: { flexGrow: 1, justifyContent: 'center', padding: spacing.md },
  card: {
    borderWidth: UI_RING.width,
    borderColor: ui.colors.warning,
    borderRadius: ui.radius.xl,
    padding: spacing.lg,
    gap: spacing.md,
  },
  title: { ...uiText('pageTitle'), color: ui.colors.warning },
  detail: { ...uiText('body'), color: ui.colors.foreground },
  actions: { gap: spacing.sm },
}));
