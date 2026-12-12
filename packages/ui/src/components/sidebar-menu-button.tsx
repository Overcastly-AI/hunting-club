import type { VariantProps } from 'class-variance-authority';
import * as Slot from 'radix-ui/slot';
import type { ComponentProps } from 'react';
import { cn } from '../lib/utils';
import { sidebarMenuButtonVariants, useSidebar } from './sidebar';
import { Tooltip, TooltipContent, TooltipTrigger } from './tooltip';

// The sidebar's item (sidebar.tsx), in a file of its own with the tooltip it shows on the rail:
// the frame (SidebarProvider, Sidebar, SidebarInset) draws the signed-in shell's placeholder
// before the admin's code loads, without the tooltip's positioning code.
export function SidebarMenuButton({
  asChild = false,
  isActive = false,
  size,
  tooltip,
  className,
  ...props
}: ComponentProps<'button'> &
  VariantProps<typeof sidebarMenuButtonVariants> & {
    asChild?: boolean;
    isActive?: boolean;
    /** Shown beside the rail when the sidebar is collapsed (the item's words). */
    tooltip?: string;
  }) {
  const { state } = useSidebar();
  const Comp = asChild ? Slot.Root : 'button';
  const button = (
    <Comp
      data-slot="sidebar-menu-button"
      data-active={isActive}
      aria-current={isActive ? 'page' : undefined}
      className={cn(sidebarMenuButtonVariants({ size }), className)}
      {...props}
    />
  );
  if (!tooltip || state !== 'collapsed') return button;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent side="right" align="center">
        {tooltip}
      </TooltipContent>
    </Tooltip>
  );
}
