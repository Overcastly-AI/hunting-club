import { cva, type VariantProps } from 'class-variance-authority';
import { PanelLeft } from 'lucide-react';
import { Slot } from 'radix-ui';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ComponentProps,
  type MouseEvent,
} from 'react';
import { breakpoints } from '@huntclub/design';
import { cn } from '../lib/utils';
import { controlIcon, focusRing } from '../lib/styles';
import { Button } from './button';
import { Separator } from './separator';
import { Tooltip, TooltipContent, TooltipTrigger } from './tooltip';

/**
 * The admin sidebar (redesign spec 6.1): variant `inset`, collapsible to a 48 icon rail by the
 * topbar's toggle or Cmd/Ctrl+B, remembered per browser. 240 wide on desktop; collapsed by
 * default from the tablet width to the desktop width; no sidebar on a phone either way up
 * (`docked:` is SIDEBAR_MEDIA; the phone has the tab bar). Items 36 tall, 2 apart, the active
 * one on `--accent`, never orange; on touch each item is 48 tall, and 48 square on the rail
 * (the whole rail's width), so every hit area is the item itself and never a neighbour's.
 */
export const SIDEBAR_STORAGE_KEY = 'hcm-sidebar';
export const SIDEBAR_KEYBOARD_SHORTCUT = 'b';

interface SidebarContextValue {
  state: 'expanded' | 'collapsed';
  open: boolean;
  setOpen: (open: boolean) => void;
  toggleSidebar: () => void;
}

const SidebarContext = createContext<SidebarContextValue | null>(null);

export function useSidebar(): SidebarContextValue {
  const context = useContext(SidebarContext);
  if (!context) throw new Error('useSidebar must be used inside a SidebarProvider');
  return context;
}

/** The reader's last choice, else open on desktop and collapsed on a tablet. */
function initialOpen(defaultOpen: boolean | undefined): boolean {
  try {
    const stored = localStorage.getItem(SIDEBAR_STORAGE_KEY);
    if (stored === 'open' || stored === 'collapsed') return stored === 'open';
  } catch {
    // Blocked storage: fall through to the default.
  }
  if (defaultOpen !== undefined) return defaultOpen;
  return typeof matchMedia === 'function'
    ? matchMedia(`(min-width: ${breakpoints.desktop}px)`).matches
    : true;
}

export function SidebarProvider({
  defaultOpen,
  open: openProp,
  onOpenChange,
  className,
  children,
  ...props
}: ComponentProps<'div'> & {
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [own, setOwn] = useState(() => initialOpen(defaultOpen));
  const open = openProp ?? own;
  const setOpen = useCallback(
    (next: boolean) => {
      if (openProp === undefined) setOwn(next);
      onOpenChange?.(next);
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? 'open' : 'collapsed');
      } catch {
        // Not remembered; it still toggles.
      }
    },
    [openProp, onOpenChange],
  );
  const toggleSidebar = useCallback(() => setOpen(!open), [open, setOpen]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === SIDEBAR_KEYBOARD_SHORTCUT && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        toggleSidebar();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggleSidebar]);

  const value = useMemo<SidebarContextValue>(
    () => ({ state: open ? 'expanded' : 'collapsed', open, setOpen, toggleSidebar }),
    [open, setOpen, toggleSidebar],
  );

  return (
    <SidebarContext.Provider value={value}>
      <div
        data-slot="sidebar-wrapper"
        className={cn('group/sidebar-wrapper flex min-h-svh w-full bg-sidebar', className)}
        {...props}
      >
        {children}
      </div>
    </SidebarContext.Provider>
  );
}

export function Sidebar({
  side = 'left',
  variant = 'inset',
  collapsible = 'icon',
  className,
  children,
  ...props
}: ComponentProps<'div'> & {
  side?: 'left' | 'right';
  variant?: 'sidebar' | 'inset';
  collapsible?: 'icon' | 'none';
}) {
  const { state } = useSidebar();
  const collapsed = collapsible === 'icon' && state === 'collapsed';
  return (
    <div
      data-slot="sidebar"
      data-state={state}
      data-collapsible={collapsed ? 'icon' : ''}
      data-variant={variant}
      data-side={side}
      className="group peer hidden text-sidebar-foreground docked:block"
    >
      {/* Holds the sidebar's width in the flow; the sidebar itself is fixed. */}
      <div
        data-slot="sidebar-gap"
        className="relative w-sidebar bg-transparent transition-[width] duration-200 ease-out group-data-[collapsible=icon]:w-sidebar-rail"
      />
      <div
        data-slot="sidebar-container"
        className={cn(
          'fixed inset-y-0 z-10 hidden h-svh w-sidebar transition-[left,right,width] duration-200 ease-out group-data-[collapsible=icon]:w-sidebar-rail docked:flex',
          side === 'left' ? 'left-0' : 'right-0',
          className,
        )}
        {...props}
      >
        <div
          data-slot="sidebar-inner"
          className="flex size-full flex-col gap-2 bg-sidebar p-2 touch:group-data-[collapsible=icon]:px-0"
        >
          {children}
        </div>
      </div>
    </div>
  );
}

/** The page beside the sidebar: an inset card (margin 8, radius 12, 1 px `--border`). */
export function SidebarInset({ className, ...props }: ComponentProps<'main'>) {
  return (
    <main
      data-slot="sidebar-inset"
      className={cn(
        'relative flex w-full min-w-0 flex-1 flex-col bg-background docked:peer-data-[variant=inset]:m-2 docked:peer-data-[variant=inset]:ml-0 docked:peer-data-[variant=inset]:overflow-hidden docked:peer-data-[variant=inset]:rounded-xl docked:peer-data-[variant=inset]:border docked:peer-data-[variant=inset]:border-border docked:peer-data-[variant=inset]:bg-card',
        className,
      )}
      {...props}
    />
  );
}

export function SidebarTrigger({
  className,
  onClick,
  label = 'Toggle sidebar',
  ...props
}: ComponentProps<typeof Button> & { label?: string }) {
  const { toggleSidebar, open } = useSidebar();
  return (
    <Button
      data-slot="sidebar-trigger"
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      aria-expanded={open}
      className={className}
      onClick={(event: MouseEvent<HTMLButtonElement>) => {
        onClick?.(event);
        toggleSidebar();
      }}
      {...props}
    >
      <PanelLeft />
    </Button>
  );
}

export function SidebarHeader({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div data-slot="sidebar-header" className={cn('flex flex-col gap-2', className)} {...props} />
  );
}

export function SidebarFooter({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="sidebar-footer"
      className={cn('mt-auto flex flex-col gap-2', className)}
      {...props}
    />
  );
}

export function SidebarSeparator({ className, ...props }: ComponentProps<typeof Separator>) {
  return (
    <Separator
      data-slot="sidebar-separator"
      className={cn('mx-2 w-auto bg-sidebar-border', className)}
      {...props}
    />
  );
}

export function SidebarContent({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="sidebar-content"
      className={cn(
        'flex min-h-0 flex-1 flex-col gap-2 overflow-auto group-data-[collapsible=icon]:overflow-hidden',
        className,
      )}
      {...props}
    />
  );
}

export function SidebarGroup({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="sidebar-group"
      className={cn('relative flex w-full min-w-0 flex-col', className)}
      {...props}
    />
  );
}

/** "Club", "Account": 32 tall, 13/500 muted, sentence case. Hidden on the rail. */
export function SidebarGroupLabel({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="sidebar-group-label"
      className={cn(
        'flex h-8 shrink-0 items-center px-2 text-section-head text-muted-foreground group-data-[collapsible=icon]:sr-only',
        className,
      )}
      {...props}
    />
  );
}

export function SidebarGroupContent({ className, ...props }: ComponentProps<'div'>) {
  return <div data-slot="sidebar-group-content" className={cn('w-full', className)} {...props} />;
}

export function SidebarMenu({ className, ...props }: ComponentProps<'ul'>) {
  return (
    <ul
      data-slot="sidebar-menu"
      className={cn('m-0 flex w-full min-w-0 list-none flex-col gap-0.5 p-0', className)}
      {...props}
    />
  );
}

export function SidebarMenuItem({ className, ...props }: ComponentProps<'li'>) {
  return (
    <li
      data-slot="sidebar-menu-item"
      className={cn('group/menu-item relative', className)}
      {...props}
    />
  );
}

export const sidebarMenuButtonVariants = cva(
  [
    'peer/menu-button flex w-full items-center gap-2 overflow-hidden rounded-md px-2 text-left text-label text-muted-foreground transition-colors',
    'hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
    'data-[active=true]:bg-sidebar-accent data-[active=true]:text-sidebar-accent-foreground',
    'disabled:pointer-events-none aria-disabled:pointer-events-none',
    'group-data-[collapsible=icon]:size-8 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0',
    // Touch: the whole 48 rail, the icon (or avatar) where it sits on a desktop, the words clipped.
    'touch:group-data-[collapsible=icon]:size-hit touch:group-data-[collapsible=icon]:justify-start',
    '[&>span:last-child]:truncate',
    focusRing,
    controlIcon,
  ],
  {
    variants: {
      size: {
        default: 'h-sidebar-item touch:h-hit touch:group-data-[collapsible=icon]:px-4',
        /** The club switcher and the account row: 48 tall. */
        lg: 'h-12 group-data-[collapsible=icon]:size-8 touch:group-data-[collapsible=icon]:px-2',
      },
    },
    defaultVariants: { size: 'default' },
  },
);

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

/** A count or status beside an item (a Badge, e.g. "Trial · 2 days"). Hidden on the rail. */
export function SidebarMenuBadge({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="sidebar-menu-badge"
      className={cn(
        'pointer-events-none absolute top-1/2 right-2 flex -translate-y-1/2 items-center group-data-[collapsible=icon]:hidden',
        className,
      )}
      {...props}
    />
  );
}
