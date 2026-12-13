// Drawing a shape on the web, the property line or an area (club admins only; the club API checks
// that too). Tap or click the map to add corners, drag a corner to move it, tap the first corner
// or Close shape to finish, then Save. Every corner is a 48 px button: focus selects it, the arrow
// keys move it, Delete removes it. "Add corner" puts one at the cross in the middle of the map,
// so the whole shape can be drawn from the keyboard. The state, the corners' words and whether a
// shape may be saved are shared with the app (draw.ts and DRAW_SUBJECTS in @huntclub/shared), and
// saving goes through the shared club API client.
import {
  canClose,
  closedForDone,
  canMoveShape,
  DRAW_SUBJECTS,
  DRAW_TOOLS,
  DRAW_TOOL_SHORT,
  drawnPolygon,
  drawProblem,
  drawStillNeeded,
  drawTitle,
  MOVE_SHAPE_HOW,
  pluralize,
  formatAcres,
  ringAcres,
  saveError,
  type DrawAction,
  type DrawState,
  type DrawSubject,
  type Polygon,
} from '@huntclub/shared';
import { Button } from '@huntclub/ui/components/button';
import { cn } from '@huntclub/ui/lib/utils';
import { CircleMinus, Eraser, Move, Pentagon, Plus, Undo2 } from 'lucide-react';
import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { FormError } from '../components/FormError';
import { useToast } from '../components/Toasts';
import { useBusyAction } from '../components/useBusyAction';
import { type MapFrame } from './mapTypes';
import { drawNote, drawPanel } from './classes';
import { DrawBar, drawCount, DrawTool, savedToast } from './drawTools';
import { InSlot, useEditSlots } from './editSlots';
import { EditPill } from './MapPill';
import { MAP_SLOTS } from './slots';
import type { DrawDispatch } from './useDrawDrag';

const centre = (frame: MapFrame) => frame.projection.unproject(...frame.cross);

interface DrawControlsProps {
  frame: MapFrame;
  state: DrawState;
  dispatch: DrawDispatch;
  /** Saves the shape as Done left it (`draw`: closed by Done when it was open). */
  onSave: (boundary: Polygon, draw: DrawState) => Promise<void>;
  onCancel: () => void;
  /** What is drawn (default: the property line). */
  subject?: DrawSubject;
  /** More fields for what is drawn (a zone's name, its delete), with the how-to. */
  fields?: ReactNode;
  /** A check of those fields (and the shape as Done leaves it) first: what to fix, or null. */
  validate?: (draw: DrawState) => string | null;
}

/**
 * The shape editor's chrome, in the page's edit slots (editSlots.tsx): the pill names what is
 * drawn, with Done (saves) and Cancel; the draw bar has the count and Add corner, Undo, Remove
 * corner and Close shape; the sheet or panel has how to draw, the subject's fields and what is
 * still needed. What may be saved is the subject's shared rule.
 */
export function DrawControls(props: DrawControlsProps) {
  const { state } = props;
  const slots = useEditSlots();
  const subject: DrawSubject = props.subject ?? DRAW_SUBJECTS.property;
  const { busy, error, errorRef, act, save } = useDrawSave(props, subject, slots.reveal);
  const problem = drawProblem(state, subject.rule);
  return (
    <>
      <InSlot slot="pill">
        <EditPill
          label={drawTitle(subject)}
          onDone={() => void save()}
          onCancel={props.onCancel}
          busy={busy}
        />
      </InSlot>
      <InSlot slot="bar">
        <DrawToolBar
          frame={props.frame}
          state={state}
          subject={subject}
          problem={problem}
          act={act}
        />
      </InSlot>
      <InSlot slot="body">
        <DrawPanel
          state={state}
          subject={subject}
          problem={problem}
          error={error}
          errorRef={errorRef}
          act={act}
        >
          {props.fields}
        </DrawPanel>
      </InSlot>
    </>
  );
}

/**
 * Done's save, and the editor's last refusal: the fields, then the shared rule, so a shape it
 * refuses is never sent. A refusal comes into view in the sheet or panel however far it was
 * scrolled; any change to the shape clears it.
 */
function useDrawSave(props: DrawControlsProps, subject: DrawSubject, reveal: () => void) {
  const { state, dispatch } = props;
  const { busy, failed: error, setFailed: setErrorState, run } = useBusyAction();
  const toast = useToast();
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [error]);
  const setError = (message: string | null) => {
    setErrorState(message);
    if (message) reveal();
  };
  const act = (action: DrawAction) => {
    setErrorState(null);
    dispatch(action);
  };
  const save = async () => {
    // Done closes a shape of three or more corners itself (closedForDone): no Close shape step.
    const draw = closedForDone(state);
    if (draw !== state) dispatch({ type: 'close' });
    const invalid = props.validate?.(draw);
    if (invalid) return setError(invalid);
    const left = drawProblem(draw, subject.rule);
    if (left) return setError(drawStillNeeded(subject, left));
    await run(
      async () => {
        await props.onSave(drawnPolygon(draw), draw);
        toast(savedToast(subject.noun));
      },
      (e) => {
        reveal();
        return saveError(e, subject.noun);
      },
      { staysBusy: true },
    );
  };
  return { busy, error, errorRef, act, save };
}

/** The draw bar: the count (and the acres once closed), then Add corner, Undo, Remove corner, Move shape and Close shape. */
function DrawToolBar(props: {
  frame: MapFrame;
  state: DrawState;
  subject: DrawSubject;
  problem: string | null;
  act: (action: DrawAction) => void;
}) {
  const { state, act } = props;
  return (
    <DrawBar
      label={`Drawing the ${props.subject.noun}`}
      count={<DrawCount state={state} problem={props.problem} />}
    >
      {state.closed ? null : (
        <DrawTool
          icon={Plus}
          short={DRAW_TOOL_SHORT.add}
          onClick={() => act({ type: 'add', at: centre(props.frame) })}
        >
          {DRAW_TOOLS.add}
        </DrawTool>
      )}
      <EditTools frame={props.frame} state={state} act={act} />
      {state.closed ? null : (
        <DrawTool
          icon={Pentagon}
          short={DRAW_TOOL_SHORT.close}
          onClick={() => act({ type: 'close' })}
          disabled={!canClose(state)}
        >
          {DRAW_TOOLS.close}
        </DrawTool>
      )}
    </DrawBar>
  );
}

/** The draw bar's tools for a shape with corners: Undo, Remove corner and Move shape. */
function EditTools(props: {
  frame: MapFrame;
  state: DrawState;
  act: (action: DrawAction) => void;
}) {
  const { state, act } = props;
  return (
    <>
      <DrawTool
        icon={Undo2}
        short={DRAW_TOOL_SHORT.undo}
        onClick={() => act({ type: 'undo' })}
        disabled={!state.history.length}
      >
        {DRAW_TOOLS.undo}
      </DrawTool>
      <DrawTool
        icon={CircleMinus}
        short={DRAW_TOOL_SHORT.remove}
        onClick={() => state.selected !== null && act({ type: 'remove', index: state.selected })}
        disabled={state.selected === null}
      >
        {DRAW_TOOLS.remove}
      </DrawTool>
      <DrawTool
        icon={Move}
        short={DRAW_TOOL_SHORT.moveShape}
        onClick={() => act({ type: 'moveShape', to: centre(props.frame), record: true })}
        disabled={!canMoveShape(state)}
      >
        {DRAW_TOOLS.moveShape}
      </DrawTool>
    </>
  );
}

/** The draw bar's count: the corners, and the acres once the shape is closed and may be saved. */
function DrawCount(props: { state: DrawState; problem: string | null }) {
  const { state, problem } = props;
  return (
    <p data-slot={MAP_SLOTS.drawCount} className={cn(drawCount, 'tabular-nums')} aria-live="polite">
      {pluralize(state.corners.length, 'corner')}
      {state.closed && !problem ? `, ${formatAcres(ringAcres(state.corners))}` : null}
    </p>
  );
}

/** The sheet or panel: why Done was refused, how to draw, Clear, the subject's fields, what is still needed. */
function DrawPanel(props: {
  state: DrawState;
  subject: DrawSubject;
  problem: string | null;
  error: string | null;
  errorRef: RefObject<HTMLParagraphElement | null>;
  act: (action: DrawAction) => void;
  children: ReactNode;
}) {
  const { state, problem, error } = props;
  const stillNeeded = problem ? drawStillNeeded(props.subject, problem) : null;
  return (
    <div data-slot={MAP_SLOTS.drawPanel} className={drawPanel}>
      {/* Why Done was refused, first: the sheet rises to the editor's top, so on a phone the
          words are on screen, never under Delete below the sheet's edge (UAT 2026-12-11). */}
      <FormError ref={props.errorRef}>{error}</FormError>
      <p className="m-0 text-body">
        {state.closed
          ? `Drag a corner to move it, or select it and use the arrow keys. ${MOVE_SHAPE_HOW} Done saves the shape.`
          : 'Click the map to add corners, or move the map and use Add corner. Drag a corner to move it.'}
      </p>
      {state.corners.length ? (
        <Button
          variant="outline"
          size="sm"
          className="justify-self-start"
          onClick={() => props.act({ type: 'clear' })}
        >
          <Eraser aria-hidden />
          {DRAW_TOOLS.clear}
        </Button>
      ) : null}
      {props.children}
      {/* What is still needed, unless the error below already says it: each once. */}
      {state.closed && stillNeeded && error !== stillNeeded ? (
        <p className={drawNote}>{stillNeeded}</p>
      ) : null}
    </div>
  );
}
