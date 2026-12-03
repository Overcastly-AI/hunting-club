import { Tabs as TabsPrimitive } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '../lib/utils';
import { controlIcon, focusRing, touchHit } from '../lib/styles';

/** Tabs (redesign spec 5): a 36 track (40 touch) on `--muted`, 30 triggers (34), the active one on `--card`. */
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
  'inline-flex h-tabs w-fit items-center justify-center gap-0.5 rounded-lg bg-muted p-[3px] text-muted-foreground';
export const tabsTriggerClass = cn(
  'inline-flex h-tabs-trigger flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-transparent px-3 text-label text-muted-foreground transition-colors hover:text-foreground disabled:pointer-events-none data-[state=active]:border-border data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-xs',
  touchHit,
  focusRing,
  controlIcon,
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
