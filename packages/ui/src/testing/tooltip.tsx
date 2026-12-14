// Shared rendering for the tooltip tests: the map's "Layers" button with its tooltip, the
// tooltip once a pending open has had its turn, and the pointer moves a browser makes.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { Button } from '../components/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../components/tooltip';

/** Renders the "Layers" button with its tooltip, opening at no delay; returns the button. */
export function renderLayers() {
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
export async function tooltip() {
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  return screen.queryByRole('tooltip');
}

/** A pointer moving over `el`; a still one (0, 0) is the move WebKit makes on a layout change. */
export const move = (el: Element, pointerType: string, movement = 4) =>
  fireEvent.pointerMove(el, { pointerType, movementX: movement, movementY: movement });

export const leave = (el: Element) => fireEvent.pointerLeave(el, { pointerType: 'mouse' });
