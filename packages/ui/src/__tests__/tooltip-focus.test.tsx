// When a tooltip opens on focus: focus that shows (the keyboard), never focus given back after a
// tap (UAT 2026-12-06). Hover: tooltip.test.tsx.
import { act, fireEvent, screen } from '@testing-library/react';
import { focusQuietly, markQuiet } from '../lib/focus';
import { stubPointerEvents } from '../testing/pointer';
import { renderLayers, tooltip } from '../testing/tooltip';

stubPointerEvents();

describe('Tooltip', () => {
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
});
