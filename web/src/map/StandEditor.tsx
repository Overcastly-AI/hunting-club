// Placing and editing a stand on the web (club admins only; the club API checks that too). A new
// stand goes where the map is tapped, or at the cross in the middle of the map (Put at the cross,
// for the keyboard); a tap moves it, a drag moves it, and with the marker focused the arrow keys
// move it. The plate names it,
// sets its type (STAND_TYPE_LABELS) and saves it, or deletes it after a confirm step. The draft and
// whether it may be saved (the shared stand schema) are shared with the app (standDraft.ts in
// @huntclub/shared), never a copy of them.
import {
  checkStand,
  isPlaced,
  PLACE_NAME_MAX,
  PUT_AT_CROSS,
  saveError,
  STAND_NOUN,
  STAND_PLACE_STEP,
  isStandNameProblem,
  STAND_TYPE_LABELS,
  STAND_TYPES,
  standDraftName,
  standEditTitle,
  TAP_SLOP,
  type StandCreate,
  type StandDraft,
  type StandType,
} from '@huntclub/shared';
import { Input } from '@huntclub/ui/components/input';
import { NativeSelect, NativeSelectOption } from '@huntclub/ui/components/native-select';
import { cn } from '@huntclub/ui/lib/utils';
import { Crosshair } from 'lucide-react';
import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { FormError } from '../components/FormError';
import { useToast } from '../components/Toasts';
import { useBusyAction } from '../components/useBusyAction';
import { LIFTED, StandMarker } from './StandMarker';
import { MapLayer } from './MapLayer';
import { mapPoint } from './clubMapLayout';
import { mapTarget, TargetHit } from './mapTargets';
import { type MapFrame } from './mapTypes';
import { drawPanel } from './classes';
import { DeleteConfirm } from './DeleteConfirm';
import { InSlot, useEditSlots } from './editSlots';
import { LabelledField } from '../components/LabelledField';
import { EditPill } from './MapPill';
import { Cross } from './DrawLayer';
import { DrawBar, drawCount, DrawTool, savedToast } from './drawTools';
import { keyMove } from './useDrawDrag';
import { MAP_SLOTS } from './slots';

/** Dragging the stand's marker, and moving it with the arrow keys (Enter puts a lifted one down). */
function useMarkerDrag(
  frame: MapFrame,
  [x, y]: [number, number],
  onMove: (to: [number, number]) => void,
  onDrop: ((to: [number, number] | null) => void) | undefined,
) {
  const { projection } = frame;
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const onPointerDown = (e: PointerEvent<SVGGElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    drag.current = { x: e.clientX, y: e.clientY, moved: false };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent<SVGGElement>) => {
    const d = drag.current;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < TAP_SLOP) return;
    d.moved = true;
    onMove(projection.unproject(...mapPoint(frame.box(), e)));
  };
  const onPointerUp = (e: PointerEvent<SVGGElement>) => {
    const moved = drag.current?.moved;
    drag.current = null;
    if (moved) onDrop?.(projection.unproject(...mapPoint(frame.box(), e)));
  };
  const onPointerCancel = () => (drag.current = null);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && onDrop) return onDrop(null);
    const by = keyMove(e);
    if (!by) return;
    e.preventDefault();
    onMove(projection.unproject(x + by[0], y + by[1]));
  };
  return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onKeyDown };
}

/**
 * The stand being placed, over the map: a 48 px button to drag or move with the arrow keys. With
 * `onDrop` (a stand picked up with its menu's Move: StandMover) it is drawn lifted, the cross
 * stays on the map, and letting go of a drag, or Enter, puts it down.
 */
export function StandMarkerLayer(props: {
  frame: MapFrame;
  draft: StandDraft;
  onMove: (to: [number, number]) => void;
  /** Put down: where a drag let go, or (Enter) null, where it is. */
  onDrop?: ((to: [number, number] | null) => void) | undefined;
  /** Its spoken name and how to move it (else "Creek Stand: drag it, or use the arrow keys…"). */
  label?: string;
}) {
  const { frame, draft } = props;
  const placed = isPlaced(draft);
  const at = placed ? frame.projection.project(draft.lon, draft.lat) : frame.cross;
  const drag = useMarkerDrag(frame, at, props.onMove, props.onDrop);
  return (
    <MapLayer width={frame.width} height={frame.height} label="Stand being placed">
      {placed && !props.onDrop ? null : <Cross at={frame.cross} />}
      {!placed ? null : (
        <g
          data-slot={MAP_SLOTS.standDraft}
          transform={`translate(${at[0].toFixed(1)} ${at[1].toFixed(1)})`}
          className={cn(mapTarget, 'cursor-move')}
          role="button"
          tabIndex={0}
          aria-label={
            props.label ?? `${standDraftName(draft)}: drag it, or use the arrow keys, to move it`
          }
          {...drag}
        >
          <TargetHit slot={MAP_SLOTS.drawHit} />
          <g transform={props.onDrop ? LIFTED : undefined}>
            <StandMarker type={draft.type} ring />
          </g>
        </g>
      )}
    </MapLayer>
  );
}

/** Done's save: the shared schema first, so a stand it refuses is never sent. */
function useStandSave(
  draft: StandDraft,
  onSave: (stand: StandCreate) => Promise<void>,
  reveal: () => void,
) {
  const { busy, failed: error, setFailed: setError, run } = useBusyAction();
  const toast = useToast();
  const [nameError, setNameError] = useState<string | null>(null);
  const problem = (e: unknown) => {
    reveal();
    return saveError(e, STAND_NOUN);
  };
  const save = async () => {
    const checked = checkStand(draft);
    const named = !isStandNameProblem(checked);
    setNameError(named ? null : checked);
    if (typeof checked === 'string') {
      setError(named ? checked : null);
      reveal();
      return;
    }
    await run(
      async () => {
        await onSave(checked);
        toast(savedToast('stand'));
      },
      problem,
      { staysBusy: true },
    );
  };
  return { busy, error, nameError, save, failed: (e: unknown) => setError(problem(e)) };
}

/**
 * The stand editor's chrome, in the page's edit slots (editSlots.tsx): the pill with Done
 * (saves) and Cancel; the draw bar with what to do next and Put at the cross; the sheet or panel
 * with the name and type, and for a placed stand, Delete stand.
 */
export function StandFields(props: {
  draft: StandDraft;
  onChange: (draft: StandDraft) => void;
  /** Puts the stand at the cross in the middle of the open map. */
  onPlaceAtCross: () => void;
  onSave: (stand: StandCreate) => Promise<void>;
  onDelete?: (() => Promise<void>) | undefined;
  onCancel: () => void;
}) {
  const { draft } = props;
  const slots = useEditSlots();
  const { busy, error, nameError, save, failed } = useStandSave(draft, props.onSave, slots.reveal);
  const placed = isPlaced(draft);
  return (
    <>
      <InSlot slot="pill">
        <EditPill
          label={standEditTitle(draft)}
          onDone={() => void save()}
          onCancel={props.onCancel}
          busy={busy}
        />
      </InSlot>
      <InSlot slot="bar">
        <PlaceBar placed={placed} onPlaceAtCross={props.onPlaceAtCross} />
      </InSlot>
      <InSlot slot="body">
        <div data-slot={MAP_SLOTS.drawPanel} className={drawPanel}>
          {/* A phone either way up keeps the stand editor short: the how-to is read out, not shown. */}
          <p className="m-0 text-body max-sm:sr-only short:sr-only">
            {placed
              ? 'Click the map to move the stand there, or drag it. With the stand selected, the arrow keys move it.'
              : 'Click the map where the stand is, or move the map and use Put at the cross.'}
          </p>
          <NameAndType draft={draft} nameError={nameError} onChange={props.onChange} />
          {props.onDelete ? (
            <DeleteConfirm
              noun="stand"
              name={draft.name}
              onDelete={props.onDelete}
              onError={failed}
              disabled={busy}
            />
          ) : null}
          <FormError>{error}</FormError>
        </div>
      </InSlot>
    </>
  );
}

/** The draw bar: what to do next and, for a stand not yet placed, Put at the cross. */
function PlaceBar(props: { placed: boolean; onPlaceAtCross: () => void }) {
  return (
    <DrawBar
      label="Placing the stand"
      count={
        <p data-slot={MAP_SLOTS.drawCount} className={drawCount}>
          {props.placed ? STAND_PLACE_STEP.placed : STAND_PLACE_STEP.unplaced}
        </p>
      }
    >
      {/* Put at the cross is how a keyboard places a new stand; a placed one moves with the arrows. */}
      {props.placed ? null : (
        <DrawTool icon={Crosshair} words onClick={props.onPlaceAtCross}>
          {PUT_AT_CROSS}
        </DrawTool>
      )}
    </DrawBar>
  );
}

/** The stand's name and type, side by side down to a side sheet's width, so both labels show at half. */
function NameAndType(props: {
  draft: StandDraft;
  nameError: string | null;
  onChange: (draft: StandDraft) => void;
}) {
  const { draft } = props;
  return (
    <div
      data-slot={MAP_SLOTS.drawFields}
      className="grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-3"
    >
      <LabelledField label="Stand name" error={props.nameError}>
        {(a11y) => (
          <Input
            {...a11y}
            maxLength={PLACE_NAME_MAX}
            value={draft.name}
            onChange={(e) => props.onChange({ ...draft, name: e.target.value })}
          />
        )}
      </LabelledField>
      <LabelledField label="Type">
        {(a11y) => (
          <NativeSelect
            {...a11y}
            value={draft.type}
            onChange={(e) => props.onChange({ ...draft, type: e.target.value as StandType })}
          >
            {STAND_TYPES.map((type) => (
              <NativeSelectOption key={type} value={type}>
                {STAND_TYPE_LABELS[type]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        )}
      </LabelledField>
    </div>
  );
}
