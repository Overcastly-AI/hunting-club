import { Tabs as TabsPrimitive } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '../lib/utils';
import { controlIcon, focusRing, touchHit } from '../lib/styles';

/**
 * Tabs (redesign spec 5): a 36 track on `--muted` with 30 triggers, the active one on `--card`;
 * on touch each trigger is drawn 48 tall (`webControlSize`, UI review 2026-12-09) and the track
 * grows round it.
 */
export function Tabs({ className, ...props }: ComponentProps<typeof TabsPrimitive.Root>) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      className={cn('flex flex-col gap-2', className)}
      {...props}
    />
  );
}

/**
 * The track's and a trigger's classes, for Tabs and for tabs drawn without a script (the public
 * site's static period switch, links with `data-state="active"` on the current one).
 */
export const tabsListClass =
  'inline-flex h-tabs touch:h-auto w-fit items-center justify-center gap-0.5 rounded-lg bg-muted p-[3px] text-muted-foreground';
export const tabsTriggerClass = cn(
  'inline-flex h-tabs-trigger touch:min-h-hit flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-transparent px-3 text-label text-muted-foreground transition-colors hover:text-foreground disabled:pointer-events-none data-[state=active]:border-border data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-xs',
  touchHit,
  focusRing,
  controlIcon,
);

/**
 * A trigger drawn as a <label> round a visually hidden radio (the public site's static period
 * switch, no script): drawn active while its radio is checked, with the ring while the radio has
 * keyboard focus. The radios carry the state to assistive technology.
 */
export const tabsRadioTriggerClass = cn(
  tabsTriggerClass,
  'cursor-pointer has-checked:border-border has-checked:bg-card has-checked:text-foreground has-checked:shadow-xs has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2 has-focus-visible:ring-offset-background',
);

export function TabsList({ className, ...props }: ComponentProps<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List data-slot="tabs-list" className={cn(tabsListClass, className)} {...props} />
  );
}

export function TabsTrigger({ className, ...props }: ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      className={cn(tabsTriggerClass, className)}
      {...props}
    />
  );
}

export function TabsContent({ className, ...props }: ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      data-slot="tabs-content"
      className={cn('flex-1 outline-none', className)}
      {...props}
    />
  );
}
