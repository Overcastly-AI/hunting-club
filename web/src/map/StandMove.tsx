// Picking a stand up to move it on My club's map (club admins only; the club API checks that
// too). A hold on a stand (or a right-click) picks it up: drag it and let go to save it there
// through the club API, with Undo in the toast; let go where it was (or right-click) for its
// menu: Move, Edit, Delete. Move picks it up to drag, click the map, use the arrow keys and Enter,
// or Put at the cross (as Move shape to the cross moves a shape). The steps, thresholds and words
// are the shared standMove.ts, the same as the app's club map editor.
import {
  carryStand,
  dropStand,
  liftStand,
  PUT_AT_CROSS,
  saveError,
  STAND_MENU_ACTIONS,
  STAND_MOVE,
  STAND_NOUN,
  standEditTitle,
  undoMove,
  type Stand,
  type StandDrop,
  type StandLift,
  type StandMenuAction,
  type StandMove,
  type StandSpot,
  type StandType,
} from '@huntclub/shared';
import { Button } from '@huntclub/ui/components/button';
import { Crosshair, Move, PenLine, Trash2, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { ClubApi } from '../api/types';
import { useToast } from '../components/Toasts';
import { drawPanel } from './classes';
import { floatRow } from './FloatBeside';
import { type MapFrame, type StandHold, type StandMenu } from './mapTypes';
import { DeleteConfirm } from './DeleteConfirm';
import { InSlot } from './editSlots';
import { EditPill } from './MapPill';
import { DrawBar, drawCount, DrawTool } from './drawTools';
import { MAP_SLOTS } from './slots';
import { StandMarkerLayer } from './StandEditor';

type LonLat = [number, number];
const spot = ([lon, lat]: LonLat): StandSpot => ({ lat, lon });

/**
 * Saves a stand's new place, showing it there until the save answers: "Creek Stand moved" with
 * Undo, or "moved back" after Undo; a refusal says why.
 */
function useStandPlaceSave(api: ClubApi, onSaved: (stand: Stand) => void) {
  const toast = useToast();
  // A stand put down, until its save shows.
  const [placing, setPlacing] = useState<{ id: string; at: StandSpot } | null>(null);
  const save = async (move: StandMove, undoing: boolean) => {
    setPlacing({ id: move.id, at: move.to });
    try {
      onSaved(await api.updateStand(move.id, move.to));
      toast(
        undoing
          ? { tone: 'success', title: STAND_MOVE.undone(move.name) }
          : {
              tone: 'success',
              title: STAND_MOVE.moved(move.name),
              action: { label: STAND_MOVE.undo, onAction: () => void save(undoMove(move), true) },
            },
      );
    } catch (e) {
      toast({ tone: 'danger', title: saveError(e, STAND_NOUN) });
    } finally {
      setPlacing(null);
    }
  };
  return { placing, save };
}

/**
 * A stand's place saved through the club API (`api.updateStand`), shown at once: put down
 * somewhere new ("Creek Stand moved", with Undo), or back by Undo. Returns the hold's handlers
 * and its menu for My club's map, and `putDown` for Move (StandMover).
 */
export function useStandMoves(props: {
  api: ClubApi;
  stands: readonly Stand[];
  /** The club API saved the stand: the page shows it. */
  onSaved: (stand: Stand) => void;
}) {
  // The stand in hand (held), and the stand whose menu is open.
  const [held, setHeld] = useState<StandLift | null>(null);
  const [menuId, setMenuId] = useState<string | null>(null);
  const { placing, save } = useStandPlaceSave(props.api, props.onSaved);
  /** Puts a picked-up stand down (at `to`, else where it is): saved, its menu, or still in hand. */
  const putDown = (lift: StandLift, to: LonLat | null): StandDrop => {
    const drop = dropStand(to ? carryStand(lift, spot(to)) : lift);
    if (drop.kind === 'move') void save(drop.move, false);
    if (drop.kind === 'menu') setMenuId(drop.id);
    return drop;
  };
  const hold: StandHold = {
    liftedId: held?.id ?? null,
    onLift: (stand) => {
      setMenuId(null);
      setHeld(liftStand(stand, 'hold'));
    },
    onCarry: (to) => setHeld((h) => h && carryStand(h, spot(to))),
    onLetGo: (to) => {
      setHeld(null);
      if (held) putDown(held, to);
    },
    onCancel: () => setHeld(null),
    onMenu: (stand) => setMenuId(stand.id),
  };
  const menuStand = props.stands.find((s) => s.id === menuId) ?? null;
  return {
    hold,
    putDown,
    /** The stand drawn away from its saved place: in hand, or put down and saving. */
    shown: held ? { id: held.id, at: held.at } : placing,
    menuStand,
    closeMenu: () => setMenuId(null),
  };
}

/** Each menu item's icon. */
const MENU_ICONS: Record<StandMenuAction, LucideIcon> = {
  move: Move,
  edit: PenLine,
  delete: Trash2,
};

/**
 * A stand's menu (StandMenu's content): Move, Edit and Delete, one 48 px row each; the arrow keys
 * go between them. Delete is the stand editor's own delete, opening at its confirm step.
 */
export function standMenu(props: {
  stand: Stand;
  onAction: (action: Exclude<StandMenuAction, 'delete'>) => void;
  onDelete: () => Promise<void>;
  onClose: () => void;
}): StandMenu {
  return {
    id: props.stand.id,
    label: STAND_MOVE.menu(props.stand.name),
    onClose: props.onClose,
    children: <StandMenuItems key={props.stand.id} {...props} />,
  };
}

function StandMenuItems(props: Parameters<typeof standMenu>[0]) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const buttons = () => [...(box.current?.querySelectorAll('button') ?? [])];
  // The confirm step takes focus from the item that opened it.
  useEffect(() => {
    if (deleting) buttons()[0]?.focus();
  }, [deleting]);
  const onKeyDown = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const all = buttons();
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    all[(at + step + all.length) % all.length]?.focus();
  };
  return (
    <div ref={box}>
      {deleting ? (
        <div className="grid gap-2 p-2">
          <DeleteConfirm
            confirming
            noun={STAND_NOUN}
            name={props.stand.name}
            onDelete={props.onDelete}
            onError={(e) => setError(saveError(e, STAND_NOUN))}
          />
          {error ? (
            <p className="m-0 text-small text-destructive" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      ) : (
        <div role="menu" aria-label={STAND_MOVE.menu(props.stand.name)} onKeyDown={onKeyDown}>
          <MenuItems
            onAction={(action) =>
              action === 'delete' ? setDeleting(true) : props.onAction(action)
            }
          />
        </div>
      )}
    </div>
  );
}

/** The menu's items, Move, Edit and Delete: a 48 px row each. */
function MenuItems(props: { onAction: (action: StandMenuAction) => void }) {
  return STAND_MENU_ACTIONS.map((action) => {
    const Icon = MENU_ICONS[action];
    return (
      <Button
        key={action}
        role="menuitem"
        variant="ghost"
        className={floatRow}
        onClick={() => props.onAction(action)}
      >
        <Icon aria-hidden className="text-muted-foreground" />
        {STAND_MOVE.actions[action]}
      </Button>
    );
  });
}

/**
 * Move (a stand's menu): the stand in hand over the map (StandMarkerLayer, lifted, the cross
 * kept), and in the page's edit slots the pill (Done puts it down where it is, Cancel), the draw
 * bar (what to do, and Put at the cross) and the how-to. A drag let go, a click on the map (the
 * page's onMapClick), Enter, Done or Put at the cross puts it down and saves it.
 */
export function StandMover(props: {
  frame: MapFrame;
  lift: StandLift;
  type: StandType;
  onCarry: (to: LonLat) => void;
  onPutDown: (to: LonLat | null) => void;
  onCancel: () => void;
}) {
  const { frame, lift } = props;
  const name = lift.name;
  const draft = { id: lift.id, name, type: props.type, ...lift.at };
  return (
    <>
      <StandMarkerLayer
        frame={frame}
        draft={draft}
        onMove={props.onCarry}
        onDrop={props.onPutDown}
        label={`${name}: ${STAND_MOVE.how}`}
      />
      <InSlot slot="pill">
        <EditPill
          label={STAND_MOVE.title(name)}
          onDone={() => props.onPutDown(null)}
          onCancel={props.onCancel}
        />
      </InSlot>
      <InSlot slot="bar">
        <PutAtCrossBar
          label={standEditTitle(draft)}
          onPut={() => props.onPutDown(frame.projection.unproject(...frame.cross))}
        />
      </InSlot>
      <InSlot slot="body">
        <div data-slot={MAP_SLOTS.drawPanel} className={drawPanel}>
          <p className="m-0 text-body">{STAND_MOVE.how}</p>
        </div>
      </InSlot>
    </>
  );
}

/** Move's draw bar: what to do, and Put at the cross. */
function PutAtCrossBar(props: { label: string; onPut: () => void }) {
  return (
    <DrawBar
      label={props.label}
      count={
        <p data-slot={MAP_SLOTS.drawCount} className={drawCount}>
          {STAND_MOVE.step}
        </p>
      }
    >
      <DrawTool icon={Crosshair} words onClick={props.onPut}>
        {PUT_AT_CROSS}
      </DrawTool>
    </DrawBar>
  );
}
