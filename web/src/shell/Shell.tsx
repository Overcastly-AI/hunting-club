import { THEME_ATTRIBUTE, type ThemeName } from '@huntclub/design';
import type { SignedInUser } from '@huntclub/shared';
import { SidebarInset, SidebarProvider } from '@huntclub/ui/components/sidebar';
import { TooltipProvider } from '@huntclub/ui/components/tooltip';
import { PortalTheme } from '@huntclub/ui/lib/portalTheme';
import { skipLinkClass } from '@huntclub/ui/components/button';
import { Fragment, useState, type ReactNode } from 'react';
import type { ClubApi } from '../api/types';
import { AccountDialogs } from './AccountDialogs';
import { MoreSheet } from './MoreSheet';
import { bleeds, type PagePath } from './routes';
import { ShellMapSurface } from './mapSurface';
import { PAGE_COLUMN, SHELL_INSET } from './layout';
import { ShellSidebar } from './ShellSidebar';
import { ShellTabBar } from './ShellTabBar';
import { Topbar } from './Topbar';
import { useShell } from './useShell';

/**
 * The signed-in admin's frame (redesign spec 6.1, 6.2). Beside the sidebar (SIDEBAR_MEDIA, the
 * `docked:` variant): shadcn's Sidebar, variant `inset`, collapsible to its 48 icon rail (open on
 * a desktop, the rail on a tablet), with the club switcher on top and the account at the bottom;
 * the page sits in a rounded inset with a 1 px border, under a 48 px topbar (sidebar toggle and
 * breadcrumb) on every page, My club's map included. On a phone either way up: no sidebar and no top bar,
 * the bottom tab bar (My club, Roster, Stands, Harvests, More), and the More sheet with the
 * other pages, the club and the account. Pages are at most 1152 px wide with 24 px gutters (16
 * on a phone), except where the map is the page (`bleed`), which fills the inset. While My club's
 * map shows, the whole shell round it (the sidebar, the topbar, the inset's edge and corners, the
 * tab bar, and what they open) takes its surfaces' theme (`ShellMapSurface`), from one
 * `data-theme` on the shell's wrapper; every other page keeps the page's.
 */
export function Shell(props: {
  api: ClubApi;
  user: SignedInUser | undefined;
  /** The page shown, or null for Page not found. */
  path: PagePath | null;
  onSignOut: () => void;
  /** The account was deleted (Delete account): sign out, saying so. */
  onAccountDeleted: () => void;
  children: ReactNode;
}) {
  const { nav, current, menus, moreSheet, switcher, operator, account, ...shell } = useShell(props);
  return (
    <ShellFrame>
      <ShellSidebar {...nav} switcher={switcher} operator={operator} account={account} />
      <SidebarInset id="main" className={SHELL_INSET}>
        <Topbar clubName={shell.clubName} page={current} />
        {/* Keyed by switch: the page mounts afresh on the club just chosen. */}
        <div className={bleeds(current) ? 'flex min-h-0 flex-1 flex-col' : PAGE_COLUMN}>
          <Fragment key={shell.switches}>{props.children}</Fragment>
        </div>
      </SidebarInset>
      <ShellTabBar
        {...nav}
        currentInMore={shell.currentInMore}
        more={{ open: menus.moreOpen, id: moreSheet, onOpen: () => menus.setMoreOpen(true) }}
      />
      <MoreSheet
        {...nav}
        id={moreSheet}
        open={menus.moreOpen}
        onOpenChange={menus.setMoreOpen}
        operator={operator}
        switcher={switcher}
        account={account}
      />
      <AccountDialogs
        api={props.api}
        me={account.me}
        deleteOpen={menus.deleteOpen}
        onDeleteOpenChange={menus.setDeleteOpen}
        onAccountDeleted={props.onAccountDeleted}
        nameOpen={menus.nameOpen}
        onNameOpenChange={menus.setNameOpen}
      />
    </ShellFrame>
  );
}

/**
 * The shell's providers and frame, with the skip link first. While My club's map shows, its
 * surfaces' theme (`useShellMapSurface`) is the shell's, from one `data-theme` on the frame.
 */
function ShellFrame(props: { children: ReactNode }) {
  const [mapSurface, setMapSurface] = useState<ThemeName | null>(null);
  const frame: Record<string, string> = mapSurface ? { [THEME_ATTRIBUTE]: mapSurface } : {};
  return (
    <ShellMapSurface.Provider value={setMapSurface}>
      <PortalTheme.Provider value={mapSurface}>
        <TooltipProvider>
          <SidebarProvider className="text-foreground" {...frame}>
            <a href="#main" className={skipLinkClass}>
              Skip to content
            </a>
            {props.children}
          </SidebarProvider>
        </TooltipProvider>
      </PortalTheme.Provider>
    </ShellMapSurface.Provider>
  );
}
