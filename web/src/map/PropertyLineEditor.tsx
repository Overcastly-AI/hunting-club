// Drawing a shape on the web, the property line or an area (club admins only; the club API checks
// that too). Tap or click the map to add corners, drag a corner to move it, tap the first corner
// or Close shape to finish, then Save. Every corner is a 48 px button: focus selects it, the arrow
// keys move it, Delete removes it. "Add corner" puts one at the cross in the middle of the map,
// so the whole shape can be drawn from the keyboard. The state, the corners' words and whether a
// shape may be saved are shared with the app (draw.ts and DRAW_SUBJECTS in @huntclub/shared), and
// saving goes through the shared club API client.
import { mapChrome } from '@huntclub/design';
import {
  canClose,
  closedForDone,
  canMoveShape,
  closesShape,
  cornerLabel,
  cornerTap,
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
  savedTitle,
  shapeCentre,
  shapeHandleLabel,
  shapeHandleLayer,
  showsShapeHandle,
  TAP_SLOP,
  type DrawAction,
  type DrawState,
  type DrawSubject,
  type Polygon,
} from '@huntclub/shared';
import { Button } from '@huntclub/ui/components/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@huntclub/ui/components/tooltip';
import { cn } from '@huntclub/ui/lib/utils';
import { CircleMinus, Eraser, Move, Pentagon, Plus, Undo2, type LucideIcon } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { useToast, type ToastMessage } from '../components/Toasts';
import { MapLayer } from './MapLayer';
import { mapPoint } from './clubMapLayout';
import { mapTarget, TargetHit } from './mapTargets';
import { PropertyLine } from './mapShapes';
import { type MapFrame } from './mapTypes';
import { drawError, drawNote, drawPanel } from './classes';
import { InSlot, useEditSlots } from './editSlots';
import { EditPill } from './MapPill';
import { ringsPath } from './plan';
import { MAP_SLOTS } from './slots';

/** A corner's dot (mapChrome.draw, shared with the app); a 48 px square takes its taps. */
const {
  corner: DOT,
  closes: DOT_CLOSES,
  cross: CROSS,
  crossWidth: CROSS_WIDTH,
  handle: HANDLE,
} = mapChrome.draw;
/** The halo around the cross and the line being drawn, px each way (the map labels' halo). */
const HALO = mapChrome.labels.text.halo;
/** Arrow keys move the selected corner this many px (ten times that with Shift). */
export const KEY_MOVE_PX = 4;

type Dispatch = (action: DrawAction) => void;

const centre = (frame: MapFrame) => frame.projection.unproject(...frame.cross);

/** The arrow keys' moves, px on the screen (ten times as far with Shift). */
export function keyMove(e: KeyboardEvent): [number, number] | undefined {
  const step = e.shiftKey ? KEY_MOVE_PX * 10 : KEY_MOVE_PX;
  const moves: Record<string, [number, number]> = {
    ArrowLeft: [-step, 0],
    ArrowRight: [step, 0],
    ArrowUp: [0, -step],
    ArrowDown: [0, step],
  };
  return moves[e.key];
}

/** The line being drawn and its corners, over the map. */
export function DrawLayer(props: {
  frame: MapFrame;
  state: DrawState;
  dispatch: Dispatch;
  /** What is drawn: its corners' group name and its move handle's (default: the property line). */
  subject?: DrawSubject;
}) {
  const { frame, state, dispatch } = props;
  const subject = props.subject ?? DRAW_SUBJECTS.property;
  const { projection, width, height } = frame;
  const points = state.corners.map(([lon, lat]) => projection.project(lon, lat));
  const drag = useRef<{ index: number; x: number; y: number; moved: boolean } | null>(null);

  const onPointerDown = (index: number) => (e: PointerEvent<SVGGElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    drag.current = { index, x: e.clientX, y: e.clientY, moved: false };
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dispatch({ type: 'select', index });
  };
  const onPointerMove = (e: PointerEvent<SVGGElement>) => {
    const d = drag.current;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < TAP_SLOP) return;
    const to = projection.unproject(...mapPoint(frame.box(), e));
    // The shape before the drag is kept once, so Undo puts the corner back where it was.
    dispatch({ type: 'move', index: d.index, to, record: !d.moved });
    d.moved = true;
  };
  const onPointerUp = (index: number) => () => {
    const d = drag.current;
    drag.current = null;
    // A tap on the first corner closes the shape (the press already selected it).
    if (d && !d.moved && closesShape(state, index)) dispatch(cornerTap(state, index));
  };
  const onKeyDown = (index: number) => (e: KeyboardEvent) => {
    const by = keyMove(e);
    if (by) {
      const [x, y] = points[index]!;
      dispatch({
        type: 'move',
        index,
        to: projection.unproject(x + by[0], y + by[1]),
        record: true,
      });
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      dispatch({ type: 'remove', index });
    } else if ((e.key === 'Enter' || e.key === ' ') && closesShape(state, index)) {
      dispatch(cornerTap(state, index));
    } else return;
    e.preventDefault();
  };

  // The whole shape's handle, at its middle: a drag moves every corner with it.
  const middle = showsShapeHandle(state) ? shapeCentre(state.corners) : null;
  const handleAt = middle ? projection.project(...middle) : null;
  const shapeDrag = useRef<{ x: number; y: number; from: [number, number]; moved: boolean } | null>(
    null,
  );
  const moveShapeBy = (from: [number, number], dx: number, dy: number, record: boolean) =>
    dispatch({ type: 'moveShape', to: projection.unproject(from[0] + dx, from[1] + dy), record });
  const onHandleDown = (e: PointerEvent<SVGGElement>) => {
    if (e.button !== 0 || !handleAt) return;
    e.stopPropagation();
    shapeDrag.current = { x: e.clientX, y: e.clientY, from: handleAt, moved: false };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onHandleMove = (e: PointerEvent<SVGGElement>) => {
    const d = shapeDrag.current;
    if (!d) return;
    const [dx, dy] = [e.clientX - d.x, e.clientY - d.y];
    if (!d.moved && Math.hypot(dx, dy) < TAP_SLOP) return;
    // The shape before the drag is kept once, so one Undo puts it all back.
    moveShapeBy(d.from, dx, dy, !d.moved);
    d.moved = true;
  };
  const onHandleKey = (e: KeyboardEvent) => {
    const by = keyMove(e);
    if (!by || !handleAt) return;
    e.preventDefault();
    moveShapeBy(handleAt, by[0], by[1], true);
  };

  const n = state.corners.length;
  const line = points
    .map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`)
    .join(' ');
  return (
    <>
      <MapLayer width={width} height={height} label={subject.corners}>
        {state.closed ? (
          <g aria-hidden="true">
            <PropertyLine d={ringsPath([state.corners], projection)} />
          </g>
        ) : (
          <g aria-hidden="true">
            {n > 1 ? (
              <g data-slot={MAP_SLOTS.drawLine} className="fill-none [stroke-linejoin:round]">
                <path
                  d={line}
                  className="stroke-map-casing"
                  strokeWidth={mapChrome.draw.line.width + 2 * HALO}
                />
                <path
                  d={line}
                  className="stroke-map-line"
                  strokeWidth={mapChrome.draw.line.width}
                  strokeDasharray={mapChrome.draw.line.dash.join(' ')}
                />
              </g>
            ) : null}
            <Cross at={frame.cross} />
          </g>
        )}
        {points.map(([x, y], index) => {
          const closes = closesShape(state, index);
          const selected = state.selected === index;
          return (
            <g
              key={index}
              data-slot={MAP_SLOTS.drawCorner}
              data-selected={selected || undefined}
              data-closes={closes || undefined}
              transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}
              className={cn(mapTarget, 'cursor-move')}
              role="button"
              tabIndex={0}
              aria-label={cornerLabel(state, index)}
              aria-pressed={selected}
              onPointerDown={onPointerDown(index)}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp(index)}
              onPointerCancel={() => (drag.current = null)}
              onFocus={() => dispatch({ type: 'select', index })}
              onKeyDown={onKeyDown(index)}
            >
              <TargetHit slot={MAP_SLOTS.drawHit} />
              <circle
                data-slot={MAP_SLOTS.drawDot}
                className={
                  selected ? 'fill-primary stroke-primary-edge' : 'fill-card stroke-foreground'
                }
                r={closes ? DOT_CLOSES : DOT}
                strokeWidth={closes ? 4 : 2}
              />
            </g>
          );
        })}
      </MapLayer>
      {handleAt ? (
        <MapLayer width={width} height={height} label={shapeHandleLayer(subject)}>
          <g
            data-slot={MAP_SLOTS.drawHandle}
            transform={`translate(${handleAt[0].toFixed(1)} ${handleAt[1].toFixed(1)})`}
            className={cn(mapTarget, 'cursor-move')}
            role="button"
            tabIndex={0}
            aria-label={shapeHandleLabel(subject)}
            onPointerDown={onHandleDown}
            onPointerMove={onHandleMove}
            onPointerUp={() => (shapeDrag.current = null)}
            onPointerCancel={() => (shapeDrag.current = null)}
            onKeyDown={onHandleKey}
          >
            <TargetHit slot={MAP_SLOTS.drawHit} />
            <circle className="fill-card stroke-foreground" r={HANDLE.size / 2} strokeWidth={2} />
            <Move
              x={-HANDLE.icon / 2}
              y={-HANDLE.icon / 2}
              size={HANDLE.icon}
              aria-hidden
              className="text-foreground"
            />
          </g>
        </MapLayer>
      ) : null}
    </>
  );
}

/** The cross in the middle of the open map (MapFrame.cross): where Add corner and Put at the cross put things. */
export function Cross(props: { at: [number, number] }) {
  const [x, y] = props.at;
  const d = `M${x - CROSS} ${y} H${x + CROSS} M${x} ${y - CROSS} V${y + CROSS}`;
  return (
    <g aria-hidden="true" className="fill-none">
      {/* The map style's ink on its halo, as the map's words (UI Director, 2026-12-11). */}
      <path d={d} className="stroke-(--map-style-halo)" strokeWidth={CROSS_WIDTH + 2 * HALO} />
      <path
        data-slot={MAP_SLOTS.drawCross}
        d={d}
        className="stroke-(--map-style-text)"
        strokeWidth={CROSS_WIDTH}
      />
    </g>
  );
}

/** The toast once a save went through ("Stand saved"); the editor has closed by then. */
export const savedToast = (noun: string): ToastMessage => ({
  tone: 'success',
  title: savedTitle(noun),
});

/**
 * A draw-bar tool, named in words on every screen (owner, 2026-12-08: the icons alone were not
 * understood, and a tablet has no hover for a tooltip), as in the app's draw bar (ShapeTools):
 * - `short`: one button `mapChrome.drawTool` in size, its icon over its short name
 *   (DRAW_TOOL_SHORT) in up to two lines; spoken by its whole name (`children`), which a tooltip
 *   also shows where the short name is cut (Move shape to the cross).
 * - `words`: its whole name beside its icon (a bar's one tool, Put at the cross).
 * Disabled, its icon and name turn muted together.
 */
export function DrawTool(
  props: {
    icon: LucideIcon;
    onClick: () => void;
    disabled?: boolean;
    children: string;
  } & ({ short: string; words?: never } | { words: true; short?: never }),
) {
  const icon = <props.icon aria-hidden />;
  if (props.words)
    return (
      <Button variant="outline" onClick={props.onClick} disabled={props.disabled}>
        {icon}
        {props.children}
      </Button>
    );
  const button = (
    <Button
      variant="ghost"
      aria-label={props.children}
      onClick={props.onClick}
      disabled={props.disabled}
      className="h-(--map-chrome-draw-tool-height) w-(--map-chrome-draw-tool-width) flex-col justify-start gap-0.5 px-0 py-1 whitespace-normal"
    >
      {icon}
      <span data-slot={MAP_SLOTS.drawToolName} className="text-center text-badge">
        {props.short}
      </span>
    </Button>
  );
  if (props.short === props.children) return button;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent>{props.children}</TooltipContent>
    </Tooltip>
  );
}

/**
 * The draw bar (`mapChrome.drawBar`): the editor's count (or next step) on one line at the foot
 * of its row (clear of the sheet's grabber), then its tools in a row, each named under its icon.
 */
export function DrawBar(props: { label: string; count: ReactNode; children?: ReactNode }) {
  return (
    <div
      data-slot={MAP_SLOTS.drawBar}
      role="group"
      aria-label={props.label}
      className="grid min-w-0 grid-rows-[var(--map-chrome-draw-bar-count)_var(--map-chrome-draw-tool-height)]"
    >
      <div className="flex min-w-0 items-end">{props.count}</div>
      <div className="flex min-w-0 items-start">{props.children}</div>
    </div>
  );
}

/** The draw bar's count or next step: one line, cut short to fit. */
export const drawCount = 'm-0 min-w-0 flex-1 truncate text-label';

/**
 * The shape editor's chrome, in the page's edit slots (editSlots.tsx): the pill names what is
 * drawn, with Done (saves) and Cancel; the draw bar has the count and Add corner, Undo, Remove
 * corner and Close shape; the sheet or panel has how to draw, the subject's fields and what is
 * still needed. What may be saved is the subject's shared rule.
 */
export function DrawControls(props: {
  frame: MapFrame;
  state: DrawState;
  dispatch: Dispatch;
  /** Saves the shape as Done left it (`draw`: closed by Done when it was open). */
  onSave: (boundary: Polygon, draw: DrawState) => Promise<void>;
  onCancel: () => void;
  /** What is drawn (default: the property line). */
  subject?: DrawSubject;
  /** More fields for what is drawn (a zone's name, its delete), with the how-to. */
  fields?: ReactNode;
  /** A check of those fields (and the shape as Done leaves it) first: what to fix, or null. */
  validate?: (draw: DrawState) => string | null;
}) {
  const { state, dispatch } = props;
  const slots = useEditSlots();
  const subject: DrawSubject = props.subject ?? DRAW_SUBJECTS.property;
  const stillNeeded = (problem: string) => drawStillNeeded(subject, problem);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const [error, setErrorState] = useState<string | null>(null);
  // A refusal comes into view in the sheet or panel however far it was scrolled.
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [error]);
  const setError = (message: string | null) => {
    setErrorState(message);
    if (message) slots.reveal();
  };
  const problem = drawProblem(state, subject.rule);
  const n = state.corners.length;
  const act = (action: DrawAction) => {
    setErrorState(null);
    dispatch(action);
  };
  const save = async () => {
    // The fields, then the shared rule: a shape it refuses is never sent.
    // Done closes a shape of three or more corners itself (closedForDone): no Close shape step.
    const draw = closedForDone(state);
    if (draw !== state) dispatch({ type: 'close' });
    const invalid = props.validate?.(draw);
    if (invalid) return setError(invalid);
    const left = drawProblem(draw, subject.rule);
    if (left) return setError(stillNeeded(left));
    setBusy(true);
    setErrorState(null);
    try {
      await props.onSave(drawnPolygon(draw), draw);
      toast(savedToast(subject.noun));
    } catch (e) {
      setError(saveError(e, subject.noun));
      setBusy(false);
    }
  };

  const count = (
    <p data-slot={MAP_SLOTS.drawCount} className={cn(drawCount, 'tabular-nums')} aria-live="polite">
      {pluralize(n, 'corner')}
      {state.closed && !problem ? `, ${formatAcres(ringAcres(state.corners))}` : null}
    </p>
  );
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
        <DrawBar label={`Drawing the ${subject.noun}`} count={count}>
          {state.closed ? null : (
            <DrawTool
              icon={Plus}
              short={DRAW_TOOL_SHORT.add}
              onClick={() => act({ type: 'add', at: centre(props.frame) })}
            >
              {DRAW_TOOLS.add}
            </DrawTool>
          )}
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
            onClick={() =>
              state.selected !== null && act({ type: 'remove', index: state.selected })
            }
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
      </InSlot>
      <InSlot slot="body">
        <div data-slot={MAP_SLOTS.drawPanel} className={drawPanel}>
          {/* Why Done was refused, first: the sheet rises to the editor's top, so on a phone the
              words are on screen, never under Delete below the sheet's edge (UAT 2026-12-11). */}
          {error ? (
            <p ref={errorRef} className={drawError} role="alert">
              {error}
            </p>
          ) : null}
          <p className="m-0 text-body">
            {state.closed
              ? `Drag a corner to move it, or select it and use the arrow keys. ${MOVE_SHAPE_HOW} Done saves the shape.`
              : 'Click the map to add corners, or move the map and use Add corner. Drag a corner to move it.'}
          </p>
          {n ? (
            <Button
              variant="outline"
              size="sm"
              className="justify-self-start"
              onClick={() => act({ type: 'clear' })}
            >
              <Eraser aria-hidden />
              {DRAW_TOOLS.clear}
            </Button>
          ) : null}
          {props.fields}
          {/* What is still needed, unless the error below already says it: each once. */}
          {state.closed && problem && error !== stillNeeded(problem) ? (
            <p className={drawNote}>{stillNeeded(problem)}</p>
          ) : null}
        </div>
      </InSlot>
    </>
  );
}
