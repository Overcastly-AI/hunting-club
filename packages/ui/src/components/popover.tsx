import { Popover as PopoverPrimitive } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '../lib/utils';
import { focusChosenRadio } from '../lib/focus';
import { usePortalContainer } from '../lib/modal';
import { usePortalTheme } from '../lib/portalTheme';
import { floatingMotion, floatingSurface } from '../lib/styles';

/**
 * Popover (redesign spec 5): radius lg, `--popover`, shadow-md, padding 12. Non-modal (Radix's
 * modal mode would inject a scroll-lock <style> the CSP blocks). Inside a Dialog or Sheet it
 * portals into that <dialog>, so it shares the top layer.
 */
export function Popover(props: ComponentProps<typeof PopoverPrimitive.Root>) {
  return <PopoverPrimitive.Root data-slot="popover" {...props} modal={false} />;
}

export function PopoverTrigger(props: ComponentProps<typeof PopoverPrimitive.Trigger>) {
  return <PopoverPrimitive.Trigger data-slot="popover-trigger" {...props} />;
}

export function PopoverAnchor(props: ComponentProps<typeof PopoverPrimitive.Anchor>) {
  return <PopoverPrimitive.Anchor data-slot="popover-anchor" {...props} />;
}

export function PopoverContent({
  className,
  align = 'center',
  sideOffset = 8,
  onOpenAutoFocus,
  ...props
}: ComponentProps<typeof PopoverPrimitive.Content>) {
  return (
    <PopoverPrimitive.Portal container={usePortalContainer()}>
      <PopoverPrimitive.Content
        {...usePortalTheme()}
        data-slot="popover-content"
        align={align}
        sideOffset={sideOffset}
        className={cn(
          'w-72 origin-(--radix-popover-content-transform-origin) p-3 outline-none',
          floatingSurface,
          floatingMotion,
          className,
        )}
        onOpenAutoFocus={(event) => {
          onOpenAutoFocus?.(event);
          if (event.defaultPrevented) return;
          // Radix focuses the first control right after this event: in a radio group, move
          // that to its chosen one.
          const content = event.currentTarget as HTMLElement;
          queueMicrotask(() => focusChosenRadio(content));
        }}
        {...props}
      />
    </PopoverPrimitive.Portal>
  );
}
