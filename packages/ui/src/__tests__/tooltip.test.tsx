// When a tooltip opens on hover: from a mouse on a device that hovers; never after a touch (UAT
// 2026-12-06, iPhone 15 and SE in WebKit: the "Layers" tooltip opened by the hover a tap leaves
// behind, and stayed). Focus: tooltip-focus.test.tsx.
import { HOVER_POINTER_MEDIA } from '@huntclub/design';
import { fireEvent, screen } from '@testing-library/react';
import { matchMediaOnly } from '../testing/media';
import { stubPointerEvents } from '../testing/pointer';
import { leave, move, renderLayers, tooltip } from '../testing/tooltip';

stubPointerEvents();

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
