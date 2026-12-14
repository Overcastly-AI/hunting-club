import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ComponentProps,
} from 'react';
import { DESKTOP_MEDIA } from '@huntclub/design/cssTokens';
import { cn } from '../lib/utils';

// The sidebar's open state (sidebar.tsx): remembered per browser, toggled by Cmd/Ctrl+B, shared
// through context with the sidebar, its trigger and its items.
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
  return typeof matchMedia === 'function' ? matchMedia(DESKTOP_MEDIA).matches : true;
}

/**
 * The sidebar's open state: controlled by `open` when given, else its own (remembered), with the
 * keyboard shortcut toggling it.
 */
function useSidebarState(
  defaultOpen: boolean | undefined,
  openProp: boolean | undefined,
  onOpenChange: ((open: boolean) => void) | undefined,
): SidebarContextValue {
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

  return useMemo<SidebarContextValue>(
    () => ({ state: open ? 'expanded' : 'collapsed', open, setOpen, toggleSidebar }),
    [open, setOpen, toggleSidebar],
  );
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
  const value = useSidebarState(defaultOpen, openProp, onOpenChange);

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
