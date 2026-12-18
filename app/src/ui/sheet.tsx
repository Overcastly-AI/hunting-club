import { mapChrome, UI_BORDER_WIDTH } from '@huntclub/design';
import { X } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { makeUiStyles, sizes, spacing as space, uiText } from '../theme';
import { Button } from './button';
import { DialogSlot } from './dialog';
import { KEYBOARD_SCROLL_PROPS, keyboardAvoidingBehavior } from './keyboard';
import { EDGE_TO_EDGE_MODAL } from './modal';
import { StatusBarBand } from './statusBarBand';

/** The tallest a sheet gets, of the screen (a steady one is always this tall). */
const SHEET_MAX_HEIGHT = '88%';

/** A sheet's Modal: see-through above it, sliding up, edge to edge on Android. */
const SHEET_MODAL = { ...EDGE_TO_EDGE_MODAL, transparent: true, animationType: 'slide' } as const;

/** The close button's spoken name. */
export const SHEET_CLOSE = 'Close';

type Props = {
  visible: boolean;
  title: string;
  /** SheetDescription under the title. */
  description?: string;
  onClose: () => void;
  children: ReactNode;
  /** SheetFooter: the sheet's actions, pinned under the scrolling content. */
  footer?: ReactNode;
  /** One ghost icon-sm Button in the header, before Close (Map layers' Fit property). */
  headerAction?: ReactNode;
  /**
   * Always its full height (88%), not its content's: a sheet whose pages differ in length (Map
   * layers and a layer's Info) never moves when the page changes.
   */
  steady?: boolean;
};

/**
 * Sheet, ported from packages/ui (redesign spec 5), side bottom: `--card`, top radius xl (12),
 * a 1 px `--border` top edge, the grabber, then SheetHeader (SheetTitle 17/24/600 and the ghost
 * icon-sm close) and the content, 16 from the sides. A modal over the map; the map's own sheet
 * (peek, half, full) keeps its detent logic (map/components/DetentSheet) and shares the grabber.
 * A text field in it (a harvest's notes, a download's name) and the footer stay above the
 * keyboard on iOS as on Android (keyboard.ts). Edge to edge on Android (EDGE_TO_EDGE_MODAL): the
 * bottom inset keeps it clear of the navigation bar.
 */
export function Sheet({
  visible,
  title,
  description,
  onClose,
  children,
  footer,
  headerAction,
  steady = false,
}: Props) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  return (
    <Modal {...SHEET_MODAL} visible={visible} onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.backdrop} behavior={keyboardAvoidingBehavior()}>
        {/* Tapping above the sheet closes it; screen readers use the Close button instead. */}
        <Pressable
          style={styles.dismiss}
          onPress={onClose}
          importantForAccessibility="no"
          accessibilityElementsHidden
        />
        <View
          accessibilityViewIsModal
          testID="sheet"
          style={[
            styles.sheet,
            steady && styles.steady,
            { paddingBottom: insets.bottom + space[4] },
          ]}
        >
          <SheetGrabber />
          <SheetTop
            title={title}
            description={description}
            headerAction={headerAction}
            onClose={onClose}
          />
          <ScrollView {...KEYBOARD_SCROLL_PROPS} contentContainerStyle={styles.content}>
            {children}
          </ScrollView>
          {footer ? <SheetFooter>{footer}</SheetFooter> : null}
        </View>
      </KeyboardAvoidingView>
      <StatusBarBand />
      <DialogSlot />
    </Modal>
  );
}

/** A modal sheet's header: its title and description, then its own action and Close. */
function SheetTop({
  title,
  description,
  headerAction,
  onClose,
}: Pick<Props, 'title' | 'description' | 'headerAction' | 'onClose'>) {
  return (
    <SheetHeader
      close={
        <>
          {headerAction}
          <Button variant="ghost" size="icon-sm" icon={X} label={SHEET_CLOSE} onPress={onClose} />
        </>
      }
    >
      <SheetTitle>{title}</SheetTitle>
      {description ? <SheetDescription>{description}</SheetDescription> : null}
    </SheetHeader>
  );
}

/**
 * The grab handle at the top of a sheet: 36 x 4 in `--input`, 6 from the top (redesign spec 3).
 * Decoration: hidden from screen readers.
 */
export function SheetGrabber() {
  return (
    <View style={useStyles().grabber} importantForAccessibility="no" accessibilityElementsHidden />
  );
}

/** Title and description, with the close button at the right. */
export function SheetHeader({ children, close }: { children: ReactNode; close?: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.header}>
      <View style={styles.headerTexts}>{children}</View>
      {close}
    </View>
  );
}

export function SheetTitle({ children }: { children: string }) {
  return (
    <Text accessibilityRole="header" style={useStyles().title}>
      {children}
    </Text>
  );
}

export function SheetDescription({ children }: { children: ReactNode }) {
  return <Text style={useStyles().description}>{children}</Text>;
}

export function SheetFooter({ children }: { children: ReactNode }) {
  return <View style={useStyles().footer}>{children}</View>;
}

const useStyles = makeUiStyles((ui) => ({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  dismiss: { flex: 1 },
  sheet: {
    maxHeight: SHEET_MAX_HEIGHT,
    backgroundColor: ui.colors.card,
    borderTopLeftRadius: ui.radius.xl,
    borderTopRightRadius: ui.radius.xl,
    borderTopWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors.border,
    boxShadow: ui.effects['ui-shadow-lg'],
  },
  steady: { height: SHEET_MAX_HEIGHT },
  grabber: {
    alignSelf: 'center',
    width: sizes.grabberWidth,
    height: sizes.grabberHeight,
    borderRadius: ui.radius.full,
    backgroundColor: ui.colors.input,
    marginTop: mapChrome.sheet.grabber.top,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space[2],
    padding: space[4],
  },
  headerTexts: { flex: 1, gap: space[1] + space[1] / 2 },
  title: { ...uiText('sheetTitle'), color: ui.colors['card-foreground'] },
  description: { ...uiText('small'), color: ui.colors['muted-foreground'] },
  content: { gap: space[4], paddingHorizontal: space[4], paddingBottom: space[2] },
  footer: { gap: space[2], padding: space[4], paddingBottom: 0 },
}));
