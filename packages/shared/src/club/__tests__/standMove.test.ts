// Picking a stand up to move it: the press thresholds, the drop, Undo and the menu's words, as
// the web admin and the app both use them.
import {
  carryStand,
  dropStand,
  liftStand,
  PUT_AT_CROSS,
  pressEnd,
  pressHeld,
  pressLifted,
  pressMoved,
  pressStart,
  STAND_HOLD_MS,
  STAND_MENU_ACTIONS,
  STAND_MOVE,
  standsShown,
  TAP_SLOP,
  undoMove,
  UNDO_WINDOW_MS,
} from '../../index';

const CREEK = { id: 'creek', name: 'Creek Stand', lat: 40.001, lon: -90.001 };
const RIDGE = { id: 'ridge', name: 'Ridge Ladder', lat: 40.002, lon: -90.002 };
const THERE = { lat: 40.003, lon: -90.004 };

describe('a press on a stand', () => {
  it('is a tap when let go before the hold, however it wobbles under TAP_SLOP', () => {
    const press = pressMoved(pressStart([100, 100]), [100 + TAP_SLOP - 1, 100]);
    expect(press.phase).toBe('pressing');
    expect(pressLifted(press)).toBe(false);
    expect(pressEnd(press)).toBe('tap');
  });

  it('is a pan of the map when it moves TAP_SLOP before the hold, and never picks up', () => {
    const moved = pressMoved(pressStart([100, 100]), [100, 100 + TAP_SLOP]);
    expect(moved.phase).toBe('panning');
    // The hold timer firing late changes nothing.
    expect(pressHeld(moved).phase).toBe('panning');
    expect(pressEnd(moved)).toBe('none');
  });

  it('picks the stand up once held, and opens the menu when let go without moving', () => {
    const held = pressHeld(pressStart([100, 100]));
    expect(held.phase).toBe('lifted');
    expect(pressLifted(held)).toBe(true);
    expect(pressEnd(pressMoved(held, [101, 101]))).toBe('menu');
  });

  it('drags a held stand once it moves TAP_SLOP, and drops it when let go', () => {
    const dragging = pressMoved(pressHeld(pressStart([100, 100])), [100 + TAP_SLOP, 100]);
    expect(dragging.phase).toBe('dragging');
    expect(pressLifted(dragging)).toBe(true);
    const further = pressMoved(dragging, [104, 160]);
    // Back near the start it is still a drag: it never becomes a tap again.
    expect(pressMoved(further, [100, 100]).phase).toBe('dragging');
    expect(further.at).toEqual([104, 160]);
    expect(pressEnd(further)).toBe('drop');
  });

  it('drags a stand already picked up (Move) at once, without a hold', () => {
    const press = pressStart([10, 10], true);
    expect(pressLifted(press)).toBe(true);
    expect(pressEnd(pressMoved(press, [10, 10 + TAP_SLOP]))).toBe('drop');
  });

  it('holds for half a second and offers Undo for ten', () => {
    expect(STAND_HOLD_MS).toBe(500);
    expect(UNDO_WINDOW_MS).toBe(10_000);
  });
});

describe('picking up and dropping', () => {
  it('drops a carried stand somewhere new as a move, and Undo puts it back', () => {
    const lift = carryStand(liftStand(CREEK, 'hold'), THERE);
    const drop = dropStand(lift);
    expect(drop).toEqual({
      kind: 'move',
      move: { id: 'creek', name: 'Creek Stand', from: { lat: 40.001, lon: -90.001 }, to: THERE },
    });
    if (drop.kind !== 'move') throw new Error('not a move');
    expect(undoMove(drop.move)).toEqual({ ...drop.move, from: THERE, to: drop.move.from });
    expect(undoMove(undoMove(drop.move))).toEqual(drop.move);
  });

  it('opens the menu for a held stand let go where it was, and keeps a Move picked up', () => {
    expect(dropStand(liftStand(CREEK, 'hold'))).toEqual({ kind: 'menu', id: 'creek' });
    const moving = liftStand(CREEK, 'move');
    expect(dropStand(moving)).toEqual({ kind: 'still', lift: moving });
    // Carried away and back again is no move.
    expect(dropStand(carryStand(carryStand(moving, THERE), CREEK)).kind).toBe('still');
  });

  it('draws the carried stand where it is carried, and the others where they are', () => {
    const lift = carryStand(liftStand(CREEK, 'hold'), THERE);
    const shown = standsShown([CREEK, RIDGE], { id: lift.id, at: lift.at });
    expect(shown).toEqual([{ ...CREEK, ...THERE }, RIDGE]);
    expect(standsShown([CREEK, RIDGE], null)).toEqual([CREEK, RIDGE]);
  });
});

describe('the words', () => {
  it('names the menu, its three actions in order, and what a drop and Undo say', () => {
    expect(STAND_MENU_ACTIONS.map((a) => STAND_MOVE.actions[a])).toEqual([
      'Move',
      'Edit',
      'Delete',
    ]);
    expect(STAND_MOVE.menu('Creek Stand')).toBe('Creek Stand: move, edit or delete');
    expect(STAND_MOVE.moved('Creek Stand')).toBe('Creek Stand moved');
    expect(STAND_MOVE.undone('Creek Stand')).toBe('Creek Stand is back where it was');
    expect(STAND_MOVE.title('Creek Stand')).toBe('Moving Creek Stand');
    // Move's how-to names the same tool the stand editor has.
    expect(STAND_MOVE.how).toContain(PUT_AT_CROSS);
  });
});
