// Stands close together on the club map (standGroups, as in the app): a tap where their targets
// overlap asks which stand, in a picker that keeps focus.
import { fireEvent, render, screen, within } from '@testing-library/react';
import { STAND_PICKER } from '@huntclub/design';
import { ClubMap } from '../map/ClubMap';
import { stubPointerEvents } from '../testing/mapPointer';
import { slot } from '../map/slots';
import { EAST, WEST } from '../testing/clubMap';
import { laidOutAs } from '../testing/mapChrome';

afterEach(() => vi.restoreAllMocks());

// A tap on the map closes the picker: its pointer, with the fields jsdom's drops.
stubPointerEvents();
/** Two stands a few metres apart (Big Oak Ladder and Field Blind) and one well away. */
const OAK = { ...WEST, id: 'oak', name: 'Big Oak Ladder' };
const BLIND = { ...EAST, id: 'blind', name: 'Field Blind', lon: -89.99995, lat: 40.00003 };
const FAR = { ...EAST, id: 'far', name: 'Far Ridge', lon: -89.99, lat: 40.006 };

function draw() {
  laidOutAs(852, 393);
  const onStandSelect = vi.fn();
  render(
    <ClubMap
      zones={[]}
      stands={[OAK, BLIND, FAR]}
      label="Close"
      onStandSelect={onStandSelect}
      interactive
    />,
  );
  const stand = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name},`) });
  return { onStandSelect, stand };
}

/** A pointer's click on a stand: the browser focuses it (tabIndex -1), then the click. */
function tap(element: HTMLElement) {
  element.focus();
  fireEvent.click(element, { detail: 1 });
}

const picker = () => screen.queryByRole('dialog', { name: STAND_PICKER.title });

describe('stands close together (standGroups, as in the app): the picker', () => {
  it('asks which stand on a tap where their 48 px targets overlap, a 48 px row each', () => {
    const { onStandSelect, stand } = draw();
    // Field Blind is drawn over Big Oak Ladder: a tap on either asks.
    tap(stand(BLIND.name));
    expect(onStandSelect).not.toHaveBeenCalled();
    const shown = picker()!;
    const rows = within(shown).getAllByRole('button');
    expect(rows.map((r) => r.textContent)).toEqual([OAK.name, BLIND.name]);
    // A 48 px row each (h-hit), on every pointer.
    for (const row of rows) expect(row.classList.contains('h-hit')).toBe(true);
    expect(document.activeElement).toBe(rows[0]);
    // A dialog over the map: the rest is out of reach while it is open.
    expect(shown.getAttribute('aria-modal')).toBe('true');
    fireEvent.click(rows[0]!);
    expect(onStandSelect).toHaveBeenCalledWith(OAK);
    expect(screen.queryByRole('dialog', { name: STAND_PICKER.title })).toBeNull();
    // Focus goes back to the stand that opened it (audit 2026-12-13), not lost to the page.
    expect(document.activeElement).toBe(stand(BLIND.name));
  });

  it('gives focus back to its stand on Esc and on a tap on the map, and keeps Tab inside', () => {
    const { stand } = draw();
    tap(stand(OAK.name));
    const rows = within(picker()!).getAllByRole('button');
    // Tab from the last row comes round to the first; Shift+Tab from the first, to the last.
    rows.at(-1)!.focus();
    fireEvent.keyDown(rows.at(-1)!, { key: 'Tab' });
    expect(document.activeElement).toBe(rows[0]);
    fireEvent.keyDown(rows[0]!, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(rows.at(-1));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(picker()).toBeNull();
    expect(document.activeElement).toBe(stand(OAK.name));

    tap(stand(OAK.name));
    expect(picker()).not.toBeNull();
    fireEvent.pointerDown(document.querySelector(slot('ground'))!, {
      clientX: 20,
      clientY: 20,
      pointerId: 1,
    });
    expect(picker()).toBeNull();
    expect(document.activeElement).toBe(stand(OAK.name));
  });
});

describe('stands close together (standGroups, as in the app): no picker', () => {
  it('closes on Esc, and opens a stand on its own at once', () => {
    const { onStandSelect, stand } = draw();
    fireEvent.click(stand(OAK.name), { detail: 1 });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: STAND_PICKER.title })).toBeNull();
    fireEvent.click(stand(FAR.name), { detail: 1 });
    expect(onStandSelect).toHaveBeenCalledWith(FAR);
    expect(screen.queryByRole('dialog', { name: STAND_PICKER.title })).toBeNull();
  });

  it('opens the stand a key or a screen reader names, with no picker', () => {
    const { onStandSelect, stand } = draw();
    fireEvent.keyDown(stand(OAK.name), { key: 'Enter' });
    expect(onStandSelect).toHaveBeenLastCalledWith(OAK);
    fireEvent.click(stand(BLIND.name), { detail: 0 });
    expect(onStandSelect).toHaveBeenLastCalledWith(BLIND);
    expect(screen.queryByRole('dialog', { name: STAND_PICKER.title })).toBeNull();
  });
});
