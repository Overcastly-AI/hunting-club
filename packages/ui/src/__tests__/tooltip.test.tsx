// When a tooltip opens: hover from a mouse on a device that hovers, and focus that shows; never
// after a touch (UAT 2026-12-06, iPhone 15 and SE in WebKit: the "Layers" tooltip opened by the
// hover a tap leaves behind, and stayed).
import { HOVER_POINTER_MEDIA } from '@huntclub/design';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { Button } from '../components/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../components/tooltip';
import { focusQuietly, markQuiet } from '../lib/focus';
import { matchMediaOnly } from '../testing/media';
import { stubPointerEvents } from '../testing/pointer';

stubPointerEvents();

function renderLayers() {
  render(
    <TooltipProvider delayDuration={0}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button aria-label="Layers" />
        </TooltipTrigger>
        <TooltipContent>Layers</TooltipContent>
      </Tooltip>
    </TooltipProvider>,
  );
  return screen.getByRole('button', { name: 'Layers' });
}

/** The tooltip, once a pending open (Radix opens on a timer, even at no delay) has had its turn. */
async function tooltip() {
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  return screen.queryByRole('tooltip');
}

/** A pointer moving over `el`; a still one (0, 0) is the move WebKit makes on a layout change. */
const move = (el: Element, pointerType: string, movement = 4) =>
  fireEvent.pointerMove(el, { pointerType, movementX: movement, movementY: movement });

const leave = (el: Element) => fireEvent.pointerLeave(el, { pointerType: 'mouse' });

afterEach(() => vi.useRealTimers());

describe('Tooltip', () => {
  it('opens on a mouse hover where the pointer hovers', async () => {
    matchMediaOnly(HOVER_POINTER_MEDIA);
    const button = renderLayers();
    move(button, 'mouse');
    expect((await screen.findByRole('tooltip')).textContent).toBe('Layers');
  });

  it('opens on no hover from a finger or a pen, nor on a phone (no hovering pointer)', async () => {
    matchMediaOnly(HOVER_POINTER_MEDIA);
    const button = renderLayers();
    for (const type of ['touch', 'pen']) {
      move(button, type);
      expect(await tooltip()).toBeNull();
    }
    matchMediaOnly(); // an iPhone: (hover: none) and (pointer: coarse)
    move(button, 'mouse');
    expect(await tooltip()).toBeNull();
  });

  it('opens on focus that shows (the keyboard), not on focus given back quietly after a tap', async () => {
    const button = renderLayers();
    act(() => focusQuietly(button));
    expect(await tooltip()).toBeNull();
    act(() => button.blur());
    act(() => button.focus());
    expect((await screen.findByRole('tooltip')).textContent).toBe('Layers');
  });

  it('opens on no focus while a finger was the last input, until a key is pressed', async () => {
    const button = renderLayers();
    // A tap closed a sheet; focus comes back to the button by script, not quietly.
    fireEvent.touchStart(document.body);
    act(() => button.focus());
    expect(await tooltip()).toBeNull();
    act(() => button.blur());
    // Tab: the keyboard's focus opens it.
    fireEvent.keyDown(document.body, { key: 'Tab' });
    act(() => button.focus());
    expect((await screen.findByRole('tooltip')).textContent).toBe('Layers');
  });

  it('opens on no focus the closing <dialog> gives back itself, marked quiet before it closes', async () => {
    const button = renderLayers();
    const clear = markQuiet(button);
    act(() => button.focus()); // WebKit's own focus return on dialog.close()
    expect(await tooltip()).toBeNull();
    // The mark lasts until it loses focus.
    act(() => button.blur());
    expect(button.hasAttribute('data-quiet-focus')).toBe(false);
    clear();
  });

  it('never opens on the hover a touch leaves, until a real mouse moves', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'performance'], now: 0 });
    matchMediaOnly(HOVER_POINTER_MEDIA); // a touch laptop or an iPad with a trackpad
    const button = renderLayers();
    // A tap, then WebKit's compatibility mouse events and its still "move" when the sheet over
    // the button closes.
    fireEvent.touchStart(button);
    fireEvent.pointerDown(button, { pointerType: 'mouse' });
    move(button, 'mouse');
    move(button, 'mouse', 0);
    expect(await tooltip()).toBeNull();
    vi.setSystemTime(3000);
    move(button, 'mouse', 0); // 3 s later, still nothing
    expect(await tooltip()).toBeNull();
    leave(button);
    // The mouse really moves: hover counts again.
    move(button, 'mouse');
    expect((await screen.findByRole('tooltip')).textContent).toBe('Layers');
  });
});
