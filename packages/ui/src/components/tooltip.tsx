import { Tooltip as TooltipPrimitive } from 'radix-ui';
import { useEffect, type ComponentProps, type FocusEvent, type PointerEvent } from 'react';
import { SHOWN_FOCUS } from '../lib/focus';
import { focusOpens, hoverOpens, trackTouch } from '../lib/hover';
import { cn } from '../lib/utils';
import { usePortalContainer } from '../lib/modal';
import { usePortalTheme } from '../lib/portalTheme';
import { floatingMotion } from '../lib/styles';

/**
 * Tooltip (redesign spec 5): on every icon button; 13 px, radius md, the theme's tooltip fill
 * (`--tooltip`: daylight's ink, inverted; the dark and red themes' raised fill, so over a night
 * map style it is that style's dark surface with light words, never a light slab: UI Director,
 * 2026-12-11) with its words (`--tooltip-foreground`) and the HUD's edge. One provider at the root
 * sets the delay.
 */
export function TooltipProvider({
  delayDuration = 300,
  ...props
}: ComponentProps<typeof TooltipPrimitive.Provider>) {
  useEffect(() => trackTouch(document), []);
  return (
    <TooltipPrimitive.Provider
      data-slot="tooltip-provider"
      delayDuration={delayDuration}
      {...props}
    />
  );
}

export function Tooltip(props: ComponentProps<typeof TooltipPrimitive.Root>) {
  return <TooltipPrimitive.Root data-slot="tooltip" {...props} />;
}

/**
 * A tooltip opens on focus only when the focus shows (`SHOWN_FOCUS`, the keyboard's): focus given
 * back quietly after a tap closed a modal (lib/focus.ts `focusQuietly`) leaves it shut, so no
 * tooltip hangs over the page (UAT 2026-12-05, iPhone 15: "Layers" over the map), nor on any focus
 * while a finger was the last input (lib/hover.ts `focusOpens`: WebKit's own focus return when a
 * <dialog> closes, UAT 2026-12-06). It opens on
 * hover only for a mouse on a device that hovers, never after a touch (lib/hover.ts
 * `hoverOpens`): WebKit's hover left by a tap opened it again (UAT 2026-12-06).
 */
export function TooltipTrigger({
  onFocus,
  onPointerMove,
  ...props
}: ComponentProps<typeof TooltipPrimitive.Trigger>) {
  return (
    <TooltipPrimitive.Trigger
      data-slot="tooltip-trigger"
      onFocus={(e: FocusEvent<HTMLButtonElement>) => {
        onFocus?.(e);
        // Radix skips its own handler.
        if (!focusShows(e.currentTarget) || !focusOpens(e.currentTarget)) e.preventDefault();
      }}
      onPointerMove={(e: PointerEvent<HTMLButtonElement>) => {
        onPointerMove?.(e);
        if (!hoverOpens(e)) e.preventDefault(); // Radix skips its own handler
      }}
      {...props}
    />
  );
}

/** Whether an element's focus shows (`SHOWN_FOCUS`); true where a browser cannot say. */
function focusShows(element: Element): boolean {
  try {
    return element.matches(SHOWN_FOCUS);
  } catch {
    return true;
  }
}

export function TooltipContent({
  className,
  sideOffset = 6,
  children,
  ...props
}: ComponentProps<typeof TooltipPrimitive.Content>) {
  return (
    <TooltipPrimitive.Portal container={usePortalContainer()}>
      <TooltipPrimitive.Content
        {...usePortalTheme()}
        data-slot="tooltip-content"
        sideOffset={sideOffset}
        className={cn(
          'z-50 w-fit max-w-hint origin-(--radix-tooltip-content-transform-origin) rounded-md border border-hud-border bg-tooltip px-2 py-1 text-small text-tooltip-foreground shadow-md',
          floatingMotion,
          className,
        )}
        {...props}
      >
        {children}
      </TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  );
}
