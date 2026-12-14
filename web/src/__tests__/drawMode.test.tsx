// Drawing a property line is its own mode on My club: the icon stack hides, Done and Cancel ride
// the pill, the draw bar heads the sheet with its named tools, and a refused Done raises it.
import { DRAW_TOOL_SHORT, DRAW_TOOLS, EDIT_PILL, PROPERTY_LINE_PROBLEMS } from '@huntclub/shared';
import { mapChrome, sheetPeek, sizes } from '@huntclub/design';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { slot } from '../map/slots';
import { phone } from '../testing/mapChrome';
import { ground, stubPointerEvents, tap, tapTriangle } from '../testing/mapPointer';
import { noLineYet } from '../testing/propertyLine';

stubPointerEvents();

it('hides the icon stack, puts Done and Cancel in the pill and the tools on the draw bar in the sheet', async () => {
  // Every element laid out at a phone's map size.
  phone();
  const { save } = await noLineYet();
  expect(screen.queryByRole('group', { name: 'Map controls' })).toBeNull();
  const pill = within(screen.getByRole('group', { name: 'Drawing property' }));
  expect(pill.getByRole('button', { name: 'Done' })).toBeTruthy();
  expect(pill.getByRole('button', { name: 'Cancel' })).toBeTruthy();
  // The draw bar heads the sheet, so it shows at the editor's peek (its tools named).
  const sheet = screen.getByRole('region', { name: 'Club panel' });
  const bar = within(within(sheet).getByRole('group', { name: 'Drawing the property' }));
  expect(bar.getByText('0 corners')).toBeTruthy();
  expect(sheet.querySelector(`${slot('sheetHandle')} ${slot('drawBar')}`)).toBeTruthy();
  expect(sheet.getAttribute('data-detent')).toBe('peek');
  expect(sheet.getAttribute('data-surface')).toBe('webEditor');
  // The footer line (scale bar and credit) rides the sheet, its clearance above the peek.
  const footer = ground()
    .closest(slot('map'))!
    .querySelector(slot('footer'))!
    .getAttribute('transform')!;
  const lift = parseFloat(sheet.parentElement!.style.getPropertyValue('--map-footer-lift'));
  expect(lift).toBe(sheetPeek('webEditor'));
  expect(Number(footer.match(/ ([-\d.]+)\)$/)![1]) - lift).toBeLessThanOrEqual(
    724 - sheetPeek('webEditor') - mapChrome.footer.clearance,
  );
  // Draw from the keyboard with the bar's tools.
  const add = () => fireEvent.click(bar.getByRole('button', { name: 'Add corner' }));
  add();
  fireEvent.keyDown(ground(), { key: 'ArrowLeft', shiftKey: true });
  add();
  fireEvent.keyDown(ground(), { key: 'ArrowUp', shiftKey: true });
  add();
  expect(bar.getByText('3 corners')).toBeTruthy();
  fireEvent.click(bar.getByRole('button', { name: 'Close shape' }));
  expect(document.querySelector(`${slot('drawBar')} ${slot('drawCount')}`)!.textContent).toMatch(
    /^3 corners, \d+ acres$/,
  );
  fireEvent.click(pill.getByRole('button', { name: 'Done' }));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  // Saved: the pill and the stack are back.
  expect(await screen.findByRole('group', { name: 'Map controls' })).toBeTruthy();
});

describe('the draw tools', () => {
  it('names every draw tool under its icon with its shared short name, and Cancel in words', async () => {
    await noLineYet();
    const bar = screen.getByRole('group', { name: 'Drawing the property' });
    const names = () =>
      [...bar.querySelectorAll(slot('drawToolName'))].map((el) => ({
        shown: el.textContent,
        spoken: el.closest('button')!.getAttribute('aria-label'),
        off: el.closest('button')!.hasAttribute('disabled'),
      }));
    // An open shape: Add corner, Undo, Remove corner, Move shape and Close shape, each shown by
    // its short name (DRAW_TOOL_SHORT) and spoken by its whole one (DRAW_TOOLS); the ones that
    // cannot act yet are disabled, their names with them.
    const open = ['add', 'undo', 'remove', 'moveShape', 'close'] as const;
    expect(names()).toEqual(
      open.map((tool) => ({
        shown: DRAW_TOOL_SHORT[tool],
        spoken: DRAW_TOOLS[tool],
        off: tool !== 'add',
      })),
    );
    // Each is one target at least 48 px wide and tall (mapChrome.drawTool).
    expect(mapChrome.drawTool.width).toBeGreaterThanOrEqual(sizes.minTapTarget);
    expect(mapChrome.drawTool.height).toBeGreaterThanOrEqual(sizes.minTapTarget);
    // A tablet has no hover: the pill's Cancel and Done are words too.
    const pill = within(screen.getByRole('group', { name: 'Drawing property' }));
    expect(pill.getByRole('button', { name: EDIT_PILL.cancel }).textContent).toBe(EDIT_PILL.cancel);
    expect(pill.getByRole('button', { name: EDIT_PILL.done }).textContent).toBe(EDIT_PILL.done);
    // Closed, the shape has no Add corner or Close shape; Undo is on.
    tapTriangle();
    fireEvent.click(within(bar).getByRole('button', { name: DRAW_TOOLS.close }));
    expect(names().map((n) => n.shown)).toEqual([
      DRAW_TOOL_SHORT.undo,
      DRAW_TOOL_SHORT.remove,
      DRAW_TOOL_SHORT.moveShape,
    ]);
    expect(names()[0]!.off).toBe(false);
  });
});

it('raises the sheet to show what to fix when Done is refused', async () => {
  await noLineYet();
  // Two corners: too few to close.
  tap(330, 170);
  tap(630, 170);
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  expect(screen.getByRole('alert').textContent).toBe(PROPERTY_LINE_PROBLEMS.tooFewPoints);
  expect(screen.getByRole('region', { name: 'Club panel' }).getAttribute('data-detent')).toBe(
    'half',
  );
});
