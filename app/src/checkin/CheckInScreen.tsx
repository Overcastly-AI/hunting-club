import { UI_BORDER_WIDTH } from '@huntclub/design';
import { ScrollView, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { MapStrip } from '../map/components/MapStrip';
import { makeUiStyles, sizes, spacing } from '../theme';
import { KEYBOARD_SCROLL_PROPS, ListSection } from '../ui';
import { CheckInHeader } from './CheckInHeader';
import { OverdueLine, ZoneOnlySharing, ZoneTaken } from './CheckInNotes';
import { ModePicker, PlacePicker } from './CheckInPickers';
import { CheckInSlide } from './CheckInSlide';
import { CHANGE_MODE } from './modes';
import { SendStatusText } from './SendStatusText';
import { useCheckInScreen } from './useCheckInScreen';

/** Space under the panel's last control, above the bottom safe-area inset. */
export const PANEL_BOTTOM = spacing.md;

type Props = {
  onCheckedIn?: () => void;
  onClose?: () => void;
  /** Opens a direct message to this hunter (Message Dale B., beside an occupied zone). */
  onMessage?: (node: number) => void;
};

/**
 * Check In (docs/DESIGN.md, Check In), opened from the map's sheet: a peek of the map, then
 * where you are hunting (at a stand, in a zone, right here or on the move), the club's stands
 * nearest first, when an overdue alert would go out, and the slider. Stands are optional: every
 * mode works without one. `onCheckedIn` runs after a check-in is sent (not a change of mode),
 * e.g. for the name prompt; `onClose` goes back to the map.
 */
export function CheckInScreen({ onCheckedIn, onClose, onMessage }: Props = {}) {
  const styles = useStyles();
  // The panel runs under the home indicator or navigation bar; its last control scrolls clear of it.
  const { bottom } = useSafeAreaInsets();
  const s = useCheckInScreen();
  const changing = s.current !== null;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <ScrollView
        {...KEYBOARD_SCROLL_PROPS}
        testID="check-in-scroll"
        contentContainerStyle={styles.scroll}
      >
        <MapStrip height={sizes.checkInMapPeek} />
        <View
          testID="check-in-panel"
          style={[styles.panel, { paddingBottom: PANEL_BOTTOM + bottom }]}
        >
          <CheckInHeader heading={s.heading} onClose={onClose} />
          {changing ? <ListSection title={CHANGE_MODE} /> : null}
          <ModePicker choices={s.choices} mode={s.draft.mode} onChoose={(m) => void s.choose(m)} />
          <PlacePicker {...s} />
          {s.taken ? <ZoneTaken taken={s.taken} {...(onMessage ? { onMessage } : {})} /> : null}
          <OverdueLine text={s.note.text} time={s.note.time} />
          {s.sharing?.policy === 'zone' ? (
            <ZoneOnlySharing
              showExact={s.sharing.showExact}
              {...(s.onShowExact ? { onShowExact: s.onShowExact } : {})}
            />
          ) : null}
          {/* The primary bar on its tactile plate, not a flat toolbar (Design, 2026-12-17). */}
          <View testID="check-in-plate" style={styles.plate}>
            <CheckInSlide
              {...s}
              hasRadio={!!s.radio}
              changing={changing}
              offerCheckIn={!s.current || s.offerChange}
              onCheckedIn={onCheckedIn}
            />
            <SendStatusText status={s.status} />
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = makeUiStyles((ui) => ({
  safe: { flex: 1, backgroundColor: ui.colors.background },
  scroll: { flexGrow: 1 },
  // The panel rises over the peek of map like a sheet.
  panel: {
    flexGrow: 1,
    marginTop: -spacing.md,
    backgroundColor: ui.colors.card,
    borderTopLeftRadius: ui.radius.xl,
    borderTopRightRadius: ui.radius.xl,
    paddingHorizontal: spacing.sm + spacing.xs,
    paddingTop: spacing.md,
    gap: spacing.sm + spacing.xs,
  },
  // The slide's plate: the card surface, radius 16, a 1 px hairline edge, its own inset.
  plate: {
    backgroundColor: ui.colors.card,
    borderRadius: sizes.checkInPlateRadius,
    borderWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors.border,
    padding: spacing.sm + spacing.xs,
    gap: spacing.sm + spacing.xs,
  },
}));
