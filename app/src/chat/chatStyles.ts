/** The Chat tab's styles, shared by its header, people list and thread. */
import { UI_BORDER_WIDTH } from '@huntclub/design';

import { makeUiStyles, spacing, uiText } from '../theme';

/** The thread's side padding, and the marked message's edge in it (px). */
const LIST_PAD = spacing.sm + spacing.xs;
const MARK_EDGE = 3;

export const useChatStyles = makeUiStyles((ui) => ({
  safe: { flex: 1, backgroundColor: ui.colors.card },
  // The thread sits in the deepest tone, between the plate header and the plate composer.
  flex: { flex: 1, backgroundColor: ui.colors.background },
  header: {
    paddingHorizontal: spacing.sm + spacing.xs,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm + spacing.xs / 2,
    gap: spacing.sm,
    backgroundColor: ui.colors.card,
  },
  title: { ...uiText('pageTitle'), color: ui.colors.foreground },
  stretch: { alignSelf: 'stretch' },
  person: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flexRow: { flex: 1 },
  // The message opened at: a blaze edge at the screen's left for a moment, like a blaze on a
  // tree (orange marks "this one").
  marked: {
    borderLeftWidth: MARK_EDGE,
    borderColor: ui.colors.primary,
    // Out in the list's side padding, so the message itself stays where it was.
    marginLeft: -LIST_PAD,
    paddingLeft: LIST_PAD - MARK_EDGE,
  },
  list: { padding: LIST_PAD, gap: spacing.sm, flexGrow: 1 },
  inverted: { transform: [{ scaleY: -1 }] },
  attach: { gap: spacing.xs, alignItems: 'flex-start' },
  attachMenu: { alignSelf: 'stretch', gap: spacing.xs },
  footer: {
    padding: spacing.sm + spacing.xs,
    gap: spacing.sm,
    borderTopWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors.border,
    backgroundColor: ui.colors.card,
  },
}));
