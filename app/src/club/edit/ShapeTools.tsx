import { mapChrome, openMapInsets, UI_BORDER_WIDTH, type SheetLayout } from '@huntclub/design';
import type { LatLon } from '@huntclub/mesh';
import {
  canClose,
  canMoveShape,
  DRAW_TOOLS,
  DRAW_TOOL_SHORT,
  drawProblem,
  drawStillNeeded,
  formatAcres,
  pluralize,
  ringAcres,
  type DrawAction,
  type DrawState,
  type DrawSubject,
} from '@huntclub/shared';
import { CircleMinus, Crosshair, Eraser, Move, Pentagon, Plus, Undo2 } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { makeUiStyles, spacing, uiText } from '../../theme';
import { Button } from '../../ui';
import { editCopy } from './copy';

/**
 * The drawing mode's pieces (docs/DESIGN.md "Map chrome" 7): the pill with its title and
 * buttons, the open map's cross, and the sheet's draw bar and words. The club map editor draws
 * the property line and zones with them, and a direct message's composer draws the pin, line or
 * zone it shares, so both draw the same way on iOS and Android.
 */

/** The editor's pill's bottom, from the map's top. */
export const PILL_BOTTOM = mapChrome.inset + mapChrome.pill.height;

const lonLat = (p: LatLon): [number, number] => [p.lon, p.lat];

/**
 * The one top pill while drawing: what is being drawn, then its buttons (Cancel, and Done or
 * Send, the one main action). A plate floating over the imagery, as on the map.
 */
export function EditPill(props: {
  title: string;
  children: ReactNode;
  style: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const styles = useStyles();
  return (
    <View
      testID={props.testID ?? 'edit-pill'}
      style={[styles.pill, props.style]}
      accessibilityRole="toolbar"
      accessibilityLabel={props.title}
    >
      <Text style={styles.pillTitle}>{props.title}</Text>
      {props.children}
    </View>
  );
}

/** The peek's one line and its draw bar, as the sheet takes them. */
export function PanelStatus({ text }: { text: string }) {
  const styles = useStyles();
  return <Text style={styles.status}>{text}</Text>;
}

export function PanelTools({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <View style={styles.tools}>{children}</View>;
}

/**
 * The middle of the open map (docs/DESIGN.md "Map chrome" 7), in points on the screen: below the
 * pill and clear of the sheet as `sheetLayout` puts it (above a bottom sheet; beside a taller
 * side sheet, or above its peek). Add corner, Move corner to the cross and Put at the cross put
 * things here.
 */
export function openMapCross(
  map: { width: number; height: number },
  sheet: SheetLayout,
  at: { top: number; left: number },
): { x: number; y: number } {
  const open = openMapInsets(sheet, { top: PILL_BOTTOM, pad: 0, pillWidth: Infinity });
  return {
    x: at.left + (open.left + map.width - open.right) / 2,
    y: at.top + (open.top + map.height - open.bottom) / 2,
  };
}

/**
 * The open map's padding on the screen (openMapInsets, the web's rule): under the pill (the
 * map's width here), clear of the sheet, `pad` in from each edge, inside the safe area (`safe`,
 * with the map's top), and `pad` above the footer line's row too (`handles`: a corner's target
 * never lands on the scale bar). A drawing map fits a ground or a zone into it.
 */
export function openMapPadding(
  sheet: SheetLayout,
  pad: number,
  safe: { top: number; right: number; bottom: number; left: number },
) {
  const o = openMapInsets(sheet, { top: PILL_BOTTOM, pad, pillWidth: Infinity, handles: true });
  return {
    top: safe.top + o.top,
    right: safe.right + o.right,
    bottom: safe.bottom + o.bottom,
    left: safe.left + o.left,
  };
}

/** What a mode puts in the sheet: its one line, the draw bar (the peek) and its fields. */
export type Panel = { status: string; actions: ReactNode; body: ReactNode };

/**
 * Drawing a shape (the property line, a zone): the count, the tools (the web's draw bar), how,
 * the subject's own fields (a zone's name and delete), and what to fix.
 */
export function shapePanel(props: {
  subject: DrawSubject;
  state: DrawState;
  dispatch: (action: DrawAction) => void;
  atCross: LatLon | null;
  error: string | null;
  fields: ReactNode;
  /** The peek's line, when it is not the corner count (a shared shape's "3 of 35 points"). */
  status?: string;
  /** How to draw, when it is not the club editor's words (a shared shape is sent, not saved). */
  how?: { open: string; closed: string };
}): Panel {
  const { state, dispatch, atCross, subject, how = editCopy.lineHow } = props;
  const problem = drawProblem(state, subject.rule);
  const still = state.closed && problem ? drawStillNeeded(subject, problem) : null;
  const selected = state.selected;
  const acres = state.closed && !problem ? `, ${formatAcres(ringAcres(state.corners))}` : '';
  return {
    status: props.status ?? `${pluralize(state.corners.length, 'corner')}${acres}`,
    actions: (
      <>
        {state.closed ? null : (
          <Tool
            icon={Plus}
            label={DRAW_TOOLS.add}
            short={DRAW_TOOL_SHORT.add}
            disabled={!atCross}
            onPress={() => atCross && dispatch({ type: 'add', at: lonLat(atCross) })}
          />
        )}
        <Tool
          icon={Crosshair}
          label={editCopy.moveToCross}
          short={editCopy.moveToCrossShort}
          disabled={selected === null || !atCross}
          onPress={() =>
            selected !== null &&
            atCross &&
            dispatch({ type: 'move', index: selected, to: lonLat(atCross), record: true })
          }
        />
        <Tool
          icon={Undo2}
          label={DRAW_TOOLS.undo}
          short={DRAW_TOOL_SHORT.undo}
          disabled={!state.history.length}
          onPress={() => dispatch({ type: 'undo' })}
        />
        <Tool
          icon={CircleMinus}
          label={DRAW_TOOLS.remove}
          short={DRAW_TOOL_SHORT.remove}
          disabled={selected === null}
          onPress={() => selected !== null && dispatch({ type: 'remove', index: selected })}
        />
        <Tool
          icon={Move}
          label={DRAW_TOOLS.moveShape}
          short={DRAW_TOOL_SHORT.moveShape}
          disabled={!canMoveShape(state) || !atCross}
          onPress={() =>
            atCross && dispatch({ type: 'moveShape', to: lonLat(atCross), record: true })
          }
        />
        {/* An open drawing (a line) never closes, so it has no Close shape. */}
        {state.closed || state.options?.open ? null : (
          <Tool
            icon={Pentagon}
            label={DRAW_TOOLS.close}
            short={DRAW_TOOL_SHORT.close}
            disabled={!canClose(state)}
            onPress={() => dispatch({ type: 'close' })}
          />
        )}
      </>
    ),
    body: (
      <>
        <HowText>{state.closed ? how.closed : how.open}</HowText>
        {state.corners.length ? <StartOver onPress={() => dispatch({ type: 'clear' })} /> : null}
        {props.fields}
        {still && still !== props.error ? <ProblemText text={still} /> : null}
        <ErrorText error={props.error} />
      </>
    ),
  };
}

/** Start over: every corner goes, to draw the shape again somewhere else (Undo brings it back). */
function StartOver({ onPress }: { onPress: () => void }) {
  const styles = useStyles();
  return (
    <View style={styles.startOver}>
      <Tool icon={Eraser} label={DRAW_TOOLS.clear} words onPress={onPress} />
    </View>
  );
}

export function HowText({ children }: { children: string }) {
  const styles = useStyles();
  return <Text style={styles.how}>{children}</Text>;
}

export function ProblemText({ text }: { text: string }) {
  const styles = useStyles();
  return <Text style={styles.problem}>{text}</Text>;
}

export function LabelText({ text }: { text: string }) {
  const styles = useStyles();
  return <Text style={styles.label}>{text}</Text>;
}

/**
 * A draw tool: its name spoken (as the web's draw bar) and drawn, either beside the icon
 * (`words`: the resting sheet's actions, a lone Put at the cross) or, in the draw bar, as its
 * short name under a 48 px icon button (owner, 2026-12-08: icons alone were not understood).
 */
export function Tool(
  props: {
    icon: typeof Plus;
    label: string;
    onPress: () => void;
    disabled?: boolean;
  } & ({ words: true; short?: never } | { words?: never; short: string }),
) {
  const styles = useStyles();
  const button = (
    <Button
      variant="outline"
      size={props.words ? 'default' : 'icon'}
      icon={props.icon}
      label={props.label}
      onPress={props.onPress}
      {...(props.disabled ? { disabled: true } : {})}
    />
  );
  if (props.words) return button;
  return (
    <View style={styles.tool}>
      {button}
      <Text
        testID="tool-short-label"
        style={[styles.toolShort, props.disabled && styles.toolShortOff]}
        accessibilityElementsHidden
        importantForAccessibility="no"
      >
        {props.short}
      </Text>
    </View>
  );
}

export function ErrorText({ error }: { error: string | null }) {
  const styles = useStyles();
  if (!error) return null;
  return (
    <Text style={styles.error} accessibilityLiveRegion="polite" accessibilityRole="alert">
      {error}
    </Text>
  );
}

/** A word button in the pill (the kit's Button, 36 drawn, its hit area 48); Done is the one main action (orange). */
export function PillButton(props: {
  label: string;
  onPress: () => void;
  primary?: boolean;
  disabled?: boolean;
}) {
  return (
    <Button
      variant={props.primary ? 'default' : 'ghost'}
      size="sm"
      label={props.label}
      onPress={props.onPress}
      {...(props.disabled ? { disabled: true } : {})}
    />
  );
}

const useStyles = makeUiStyles((ui) => ({
  // The one top pill, as on the map: a plate floating over the imagery.
  pill: {
    position: 'absolute',
    minHeight: mapChrome.pill.height,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    borderRadius: ui.radius.full,
    borderWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors.border,
    backgroundColor: ui.colors.card,
  },
  pillTitle: { ...uiText('label'), color: ui.colors.foreground, flex: 1 },
  // The sheet's peek: its one line, and the draw bar (wrapping on a narrow side sheet).
  status: { ...uiText('title'), color: ui.colors.foreground },
  tools: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    // Each tool's column is wider than its 48 px hit area, so they never overlap.
    columnGap: 0,
    rowGap: spacing.sm,
    paddingBottom: spacing.xs,
  },
  // A draw tool: its button over its short name, in a column wide enough for two short lines.
  tool: { width: mapChrome.drawTool.width, alignItems: 'center', gap: spacing.xs },
  toolShort: { ...uiText('badge'), color: ui.colors.foreground, textAlign: 'center' },
  toolShortOff: { color: ui.colors['muted-foreground'] },
  // Its own width, at the start of the row (not stretched across the sheet).
  startOver: { flexDirection: 'row' },
  how: { ...uiText('body'), color: ui.colors.foreground, flexShrink: 1, flexGrow: 1 },
  label: { ...uiText('label'), color: ui.colors.foreground },
  problem: { ...uiText('label'), color: ui.colors.foreground },
  error: { ...uiText('label'), color: ui.colors.destructive },
}));
