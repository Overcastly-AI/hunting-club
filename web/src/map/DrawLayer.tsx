// What is being drawn, over the web map (PropertyLineEditor's DrawControls edit it): the line and
// its corners, each a 48 px button, the whole shape's move handle, and the cross in the middle.
import { mapChrome } from '@huntclub/design';
import {
  closesShape,
  cornerLabel,
  DRAW_SUBJECTS,
  shapeHandleLabel,
  shapeHandleLayer,
  type DrawState,
  type DrawSubject,
} from '@huntclub/shared';
import { cn } from '@huntclub/ui/lib/utils';
import { Move } from 'lucide-react';
import { MapLayer } from './MapLayer';
import { mapTarget, TargetHit } from './mapTargets';
import { PropertyLine } from './mapShapes';
import { type MapFrame } from './mapTypes';
import { ringsPath } from './plan';
import { MAP_SLOTS } from './slots';
import {
  useCornerDrag,
  useShapeHandle,
  type CornerDrag,
  type DrawDispatch,
  type ShapeHandle,
} from './useDrawDrag';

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

/** The line being drawn and its corners, over the map. */
export function DrawLayer(props: {
  frame: MapFrame;
  state: DrawState;
  dispatch: DrawDispatch;
  /** What is drawn: its corners' group name and its move handle's (default: the property line). */
  subject?: DrawSubject;
}) {
  const { frame, state, dispatch } = props;
  const subject = props.subject ?? DRAW_SUBJECTS.property;
  const corners = useCornerDrag(frame, state, dispatch);
  const shape = useShapeHandle(frame, state, dispatch);
  return (
    <>
      <MapLayer width={frame.width} height={frame.height} label={subject.corners}>
        <DrawnLine frame={frame} state={state} points={corners.points} />
        {corners.points.map((at, index) => (
          <DrawCorner
            key={index}
            at={at}
            index={index}
            state={state}
            onSelect={() => dispatch({ type: 'select', index })}
            drag={corners}
          />
        ))}
      </MapLayer>
      {shape.handleAt ? (
        <MapLayer width={frame.width} height={frame.height} label={shapeHandleLayer(subject)}>
          <ShapeMoveHandle at={shape.handleAt} subject={subject} handlers={shape.handlers} />
        </MapLayer>
      ) : null}
    </>
  );
}

/** The shape once closed; while it is open, the dashed line so far and the cross. */
function DrawnLine(props: { frame: MapFrame; state: DrawState; points: [number, number][] }) {
  const { frame, state } = props;
  const line = props.points
    .map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`)
    .join(' ');
  return state.closed ? (
    <g aria-hidden="true">
      <PropertyLine d={ringsPath([state.corners], frame.projection)} />
    </g>
  ) : (
    <g aria-hidden="true">
      {state.corners.length > 1 ? (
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
  );
}

/** A corner: a 48 px button with its dot, larger on the first corner while it closes the shape. */
function DrawCorner(props: {
  at: [number, number];
  index: number;
  state: DrawState;
  onSelect: () => void;
  drag: CornerDrag;
}) {
  const { index, state, drag } = props;
  const [x, y] = props.at;
  const closes = closesShape(state, index);
  const selected = state.selected === index;
  return (
    <g
      data-slot={MAP_SLOTS.drawCorner}
      data-selected={selected || undefined}
      data-closes={closes || undefined}
      transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}
      className={cn(mapTarget, 'cursor-move')}
      role="button"
      tabIndex={0}
      aria-label={cornerLabel(state, index)}
      aria-pressed={selected}
      onPointerDown={drag.onPointerDown(index)}
      onPointerMove={drag.onPointerMove}
      onPointerUp={drag.onPointerUp(index)}
      onPointerCancel={drag.onPointerCancel}
      onFocus={props.onSelect}
      onKeyDown={drag.onKeyDown(index)}
    >
      <TargetHit slot={MAP_SLOTS.drawHit} />
      <circle
        data-slot={MAP_SLOTS.drawDot}
        className={selected ? 'fill-primary stroke-primary-edge' : 'fill-card stroke-foreground'}
        r={closes ? DOT_CLOSES : DOT}
        strokeWidth={closes ? 4 : 2}
      />
    </g>
  );
}

/** The whole shape's move handle, at its middle: a 48 px button with the move icon. */
function ShapeMoveHandle(props: {
  at: [number, number];
  subject: DrawSubject;
  handlers: ShapeHandle;
}) {
  const [x, y] = props.at;
  return (
    <g
      data-slot={MAP_SLOTS.drawHandle}
      transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}
      className={cn(mapTarget, 'cursor-move')}
      role="button"
      tabIndex={0}
      aria-label={shapeHandleLabel(props.subject)}
      {...props.handlers}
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
