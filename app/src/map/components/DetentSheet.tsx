import {
  SHEET_DETENTS,
  SHEET_TOGGLE,
  UI_BORDER_WIDTH,
  mapChrome,
  sheetDetentHeights,
  sheetWidth,
  snapDetent,
  type SheetDetent,
} from '@huntclub/design';
import { ChevronDown } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  PanResponder,
  ScrollView,
  Text,
  View,
  type AccessibilityActionEvent,
  type LayoutChangeEvent,
} from 'react-native';

import { Button, SheetGrabber } from '../../ui';
import { makeUiStyles, spacing, uiText } from '../../theme';
import { useShortWindow } from '../useShortWindow';

/** What each detent is called to a screen reader. */
export const DETENT_NAMES: Record<SheetDetent, string> = {
  peek: 'Peek',
  half: 'Half open',
  full: 'Open',
};

/** A press that moves less than this is not a drag. */
const DRAG_SLOP = 4;

type Props = {
  /**
   * Which peek it has (`sheetPeek`): `app`, the Map tab's 88 px, the status beside the actions in
   * one 48 px row under the grabber (redesign spec 6.8); `editor`, the club map editor's, its 48
   * px grabber zone (with the status) over its tool row.
   */
  surface: 'app' | 'editor';
  /** Where the map starts under the status bar, and how tall it is down to the tab bar. */
  mapTop: number;
  mapHeight: number;
  /** Where the map's safe area starts at the left (the notch, on its side), and how wide it is. */
  mapLeft: number;
  mapWidth: number;
  /** At full, the header: this name in place of the status, beside a collapse button. */
  title: string;
  detent: SheetDetent;
  onDetent: (detent: SheetDetent) => void;
  reduceMotion: boolean;
  /** The status (the Map tab's two lines, the editor's one); its words are spoken for the handle. */
  status: ReactNode;
  statusSpoken: string;
  /** The actions in the peek: always on screen. */
  actions: ReactNode;
  /** What half and full show under the peek. */
  children: ReactNode;
  /**
   * The peek's measured height, px, and where a new one goes (`useMeasuredPeek`, held by the
   * screen): the screen lays out its chrome from the same heights (`sheetDetentHeights`), so
   * the footer line stays above a peek that grew (a status on two lines, large text).
   */
  measuredPeek: number;
  onMeasuredPeek: (px: number) => void;
  testID?: string;
};

/**
 * The sheet's measured peek, px (0 until laid out), held by the screen that lays out its map's
 * chrome from it: `sheetDetentHeights(…, measuredPeek)` for the sheet and `sheetLayout` alike.
 */
export function useMeasuredPeek() {
  const [measuredPeek, onMeasuredPeek] = useState(0);
  return { measuredPeek, onMeasuredPeek };
}

/**
 * One bottom sheet with real detents (docs/design/redesign-spec.md 6.8): peek (`sheetPeek`), half
 * and full of the map. `--card`, top radius 12, a 1 px `--border` top edge and the grabber 36 x 4
 * at 6 from the top. On a short window (`useShortWindow`) it is the side sheet
 * (`mapChrome.sheet.side`, `sheetLayout`): docked bottom left, the map open beside it, and at full
 * the map's whole height beside it rather than over it. The whole peek drags it (a press on a
 * button there is still a press); a release snaps to the nearest detent, and a flick moves one
 * detent its way (snapDetent). Screen readers move it with swipe up and down on the status. The
 * peek never hides. At full it covers the map with its own header: the title (the club's name)
 * and a 48 px collapse button that returns it to half (the map screen hides its pill, icon group
 * and footer meanwhile, but for a side sheet). Built on React Native's own PanResponder and
 * Animated: no gesture library.
 */
export function DetentSheet(props: Props) {
  const styles = useStyles();
  const full = props.detent === 'full';
  const short = useShortWindow();
  const { measuredPeek, onMeasuredPeek } = props;
  // A peek measured taller (two status lines, large text) is never cut (sheetDetentHeights).
  const heights = useMemo(
    () => sheetDetentHeights(props.mapHeight, props.surface, short, measuredPeek),
    [props.mapHeight, props.surface, measuredPeek, short],
  );
  const offsetOf = (detent: SheetDetent) => heights.full - heights[detent];
  const [translate] = useState(() => new Animated.Value(offsetOf(props.detent)));

  const settle = (detent: SheetDetent, animate = true) => {
    const toValue = heights.full - heights[detent];
    if (props.reduceMotion || !animate) translate.setValue(toValue);
    else
      Animated.spring(translate, {
        toValue,
        useNativeDriver: true,
        bounciness: 0,
        speed: 18,
      }).start();
  };
  // A new detent slides there; a new map size (or the first layout) just moves it.
  const shownDetent = useRef(props.detent);
  useEffect(() => {
    settle(props.detent, shownDetent.current !== props.detent);
    shownDetent.current = props.detent;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- settle is new each render; this moves only on a new detent, map size or motion setting
  }, [props.detent, heights, props.reduceMotion]);

  const { detent, onDetent } = props;
  // Made again when the detent or the map's size changes (never during a drag).
  const pan = useMemo(() => {
    // A drag starts from the detent the sheet is at: its offset down from full.
    const from = heights.full - heights[detent];
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dy) > DRAG_SLOP,
      onPanResponderGrant: () => translate.stopAnimation(),
      onPanResponderMove: (_e, g) => {
        translate.setValue(Math.min(heights.full - heights.peek, Math.max(0, from + g.dy)));
      },
      onPanResponderRelease: (_e, g) => {
        const height = heights.full - (from + g.dy);
        // PanResponder's vy is px per ms, positive downward, as snapDetent takes it.
        const next = snapDetent(heights, detent, height, g.vy);
        if (next === detent) settle(detent);
        onDetent(next);
      },
      onPanResponderTerminate: () => settle(detent),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- settle is new each render; the responder is made again only on a new detent or map size, never mid-drag
  }, [translate, heights, detent, onDetent, props.reduceMotion]);

  const step = (event: AccessibilityActionEvent) => {
    const at = SHEET_DETENTS.indexOf(props.detent);
    const by = event.nativeEvent.actionName === 'increment' ? 1 : -1;
    const next = SHEET_DETENTS[Math.max(0, Math.min(SHEET_DETENTS.length - 1, at + by))]!;
    props.onDetent(next);
  };

  const inline = props.surface === 'app';
  const handle = (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={full ? props.title : props.statusSpoken}
      accessibilityValue={{ text: DETENT_NAMES[props.detent] }}
      accessibilityHint="Swipe up or down to show more or less"
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={step}
      style={inline ? styles.status : styles.zoneHandle}
      testID="map-sheet-handle"
    >
      {inline ? null : <SheetGrabber />}
      {full ? (
        <Text testID="map-sheet-title" style={styles.title}>
          {props.title}
        </Text>
      ) : (
        props.status
      )}
    </View>
  );
  // Outside the handle's one accessible element, so a screen reader reaches it on its own.
  const collapse = full ? (
    <Button
      variant="ghost"
      size="icon"
      icon={ChevronDown}
      label={SHEET_TOGGLE.less}
      onPress={() => props.onDetent('half')}
    />
  ) : null;

  return (
    <Animated.View
      testID={props.testID}
      style={[
        styles.sheet,
        // On a short window the side sheet: docked bottom left in the safe area, the map beside it.
        short
          ? { left: props.mapLeft, width: sheetWidth(props.mapWidth, true) }
          : { left: 0, right: 0 },
        { top: props.mapTop + props.mapHeight - heights.full },
        { transform: [{ translateY: translate }] },
      ]}
    >
      <View
        {...pan.panHandlers}
        testID="map-sheet-peek"
        style={inline ? styles.peek : null}
        onLayout={(e: LayoutChangeEvent) => onMeasuredPeek(e.nativeEvent.layout.height)}
      >
        {inline ? (
          <>
            <SheetGrabber />
            {/* The one row: the status (or, at full, the title and Show less), then the actions. */}
            <View testID="map-sheet-peek-actions" style={styles.row}>
              {handle}
              {collapse}
              {props.actions}
            </View>
          </>
        ) : (
          <>
            <View style={styles.zone}>
              {handle}
              {collapse}
            </View>
            <View testID="map-sheet-peek-actions" style={styles.tools}>
              {props.actions}
            </View>
          </>
        )}
      </View>
      <ScrollView
        scrollEnabled={props.detent === 'full'}
        contentContainerStyle={inline ? styles.sections : styles.more}
        // Hidden from screen readers at peek, where it is off screen.
        importantForAccessibility={props.detent === 'peek' ? 'no-hide-descendants' : 'auto'}
        accessibilityElementsHidden={props.detent === 'peek'}
      >
        {props.children}
      </ScrollView>
    </Animated.View>
  );
}

/**
 * The status block's share of the row before the actions take theirs, px: with the actions (Ask
 * for a Hand 48 and Check In 128, 8 apart) it fills a 360 px side sheet's row, and at large text
 * sizes, where Check In grows, the actions wrap under it instead of breaking its words.
 */
const STATUS_BASIS = 120;

/** The sheet's side padding (redesign spec 4). */
const SIDE = spacing[4];

const useStyles = makeUiStyles((ui) => ({
  sheet: {
    position: 'absolute',
    bottom: 0,
    backgroundColor: ui.colors.card,
    borderTopLeftRadius: ui.radius.xl,
    borderTopRightRadius: ui.radius.xl,
    borderTopWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors.border,
    boxShadow: ui.effects['ui-shadow-lg'],
  },
  // The Map tab's peek: the grabber, 10 below it the 48 px row, and the foot under the row.
  peek: { paddingBottom: mapChrome.sheet.peekFoot },
  row: {
    minHeight: mapChrome.sheet.actionRow,
    marginTop: mapChrome.sheet.grabber.gap,
    flexDirection: 'row',
    // With large text the actions wrap under the status rather than squeeze its words.
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: spacing[2],
    paddingHorizontal: SIDE,
  },
  status: {
    minHeight: mapChrome.sheet.actionRow,
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: STATUS_BASIS,
    justifyContent: 'center',
  },
  title: { ...uiText('title'), color: ui.colors.foreground },
  // The club map editor's 48 px zone (the grabber over its status line), then its tool row.
  zone: { flexDirection: 'row', alignItems: 'flex-end' },
  zoneHandle: {
    flex: 1,
    minHeight: mapChrome.sheet.handleZone,
    paddingHorizontal: SIDE,
    paddingBottom: spacing[1],
    gap: spacing[1],
  },
  tools: {
    minHeight: mapChrome.sheet.editorToolRow,
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: spacing[2],
    paddingHorizontal: spacing[3],
  },
  more: { gap: spacing[2], padding: spacing[3] },
  // The Map tab's sections: hairlines between them, 16 from the sides.
  sections: { paddingHorizontal: SIDE, paddingBottom: spacing[4] },
}));
