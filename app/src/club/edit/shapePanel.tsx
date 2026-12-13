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
import { View } from 'react-native';

import { lonLat } from '../../map/geo';
import { makeUiStyles } from '../../theme';
import { editCopy } from './copy';
import { ErrorText, HowText, ProblemText, Tool, type Panel } from './ShapeTools';

type ShapePanelProps = {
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
};

/**
 * Drawing a shape (the property line, a zone): the count, the tools (the web's draw bar), how,
 * the subject's own fields (a zone's name and delete), and what to fix.
 */
export function shapePanel(props: ShapePanelProps): Panel {
  const { state, dispatch, atCross, subject, how = editCopy.lineHow } = props;
  const problem = drawProblem(state, subject.rule);
  const still = state.closed && problem ? drawStillNeeded(subject, problem) : null;
  const acres = state.closed && !problem ? `, ${formatAcres(ringAcres(state.corners))}` : '';
  return {
    status: props.status ?? `${pluralize(state.corners.length, 'corner')}${acres}`,
    actions: drawBar(state, dispatch, atCross),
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

/**
 * The draw bar: Add corner (until the shape closes), Move corner to the cross, Undo, Remove
 * corner, Move shape and Close shape.
 */
function drawBar(
  state: DrawState,
  dispatch: (action: DrawAction) => void,
  atCross: LatLon | null,
): ReactNode {
  return (
    <>
      {cornerTools(state, dispatch, atCross)}
      {shapeTools(state, dispatch, atCross)}
    </>
  );
}

/** The corner tools: Add corner (until the shape closes), Move corner to the cross, Undo, Remove. */
function cornerTools(
  state: DrawState,
  dispatch: (action: DrawAction) => void,
  atCross: LatLon | null,
): ReactNode {
  const selected = state.selected;
  return (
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
    </>
  );
}

/** The whole shape's tools: Move shape, and Close shape (never for an open drawing). */
function shapeTools(
  state: DrawState,
  dispatch: (action: DrawAction) => void,
  atCross: LatLon | null,
): ReactNode {
  return (
    <>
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
  );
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

const useStyles = makeUiStyles(() => ({
  // Its own width, at the start of the row (not stretched across the sheet).
  startOver: { flexDirection: 'row' },
}));
