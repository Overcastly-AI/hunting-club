import { Switch as SwitchPrimitive } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '../lib/utils';
import { focusRing, touchHit } from '../lib/styles';

/**
 * Switch (redesign spec 3): 32 x 18 with a 12 knob on desktop, 40 x 24 with an 18 knob on touch.
 * Off: the `--input` edge on the page fill. On: a `--foreground` track and a `--card` knob, not
 * orange (orange stays for the main action).
 */
export function Switch({ className, ...props }: ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        'peer inline-flex h-switch-height w-switch-width shrink-0 items-center rounded-full border border-input bg-background px-0.5 transition-colors disabled:cursor-not-allowed disabled:border-border disabled:bg-muted data-[state=checked]:border-foreground data-[state=checked]:bg-foreground',
        touchHit,
        focusRing,
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className="pointer-events-none block size-switch-knob rounded-full bg-muted-foreground transition-transform data-[state=checked]:translate-x-[calc(var(--ui-switch-width)-var(--ui-switch-knob)-6px)] data-[state=checked]:bg-card"
      />
    </SwitchPrimitive.Root>
  );
}
