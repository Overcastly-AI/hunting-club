import { THEME_ATTRIBUTE, type ThemeName } from '@huntclub/design';
import {
  atClubLimit,
  DISPLAY_NAME_PURPOSE,
  MEMBER_ACTIONS,
  type SignedInUser,
} from '@huntclub/shared';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@huntclub/ui/components/breadcrumb';
import { Separator } from '@huntclub/ui/components/separator';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@huntclub/ui/components/sheet';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from '@huntclub/ui/components/sidebar';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@huntclub/ui/components/tooltip';
import { PortalTheme } from '@huntclub/ui/lib/portalTheme';
import { focusRing } from '@huntclub/ui/lib/styles';
import { cn } from '@huntclub/ui/lib/utils';
import { ChevronRight } from 'lucide-react';
import { Fragment, useCallback, useEffect, useId, useState, type ReactNode } from 'react';
import type { ClubApi } from '../api/types';
import {
  BILLING_ALERT_LABELS,
  BILLING_ALERT_STATUS,
  billingAlert,
  type BillingAlert,
} from '../billingStatus';
import { DeleteAccountDialog } from '../components/DeleteAccountDialog';
import { STATUSES, StatusBadge } from '../components/StatusBadge';
import { useToast } from '../components/Toasts';
import { NameDialog, YOUR_NAME } from '../pages/YourName';
import { AccountMenu, AccountPanel } from './Account';
import { ClubRows } from './ClubRows';
import { ClubSwitcher } from './ClubSwitcher';
import type { SwitcherState } from './clubIdentity';
import { listRow } from './listRow';
import { bleeds, isOperatorPage, PAGES, pageHref, type AdminPage, type PagePath } from './routes';
import { useOperator } from './useOperator';
import { MORE_LABEL, MoreIcon, TabMark, TABS, tabClass } from './tabBar';
import { ShellReloadContext, useMyClubs, useShellClub } from './shellClub';
import { ShellMapSurface } from './mapSurface';
import { PAGE_COLUMN, SHELL_INSET, SHELL_TOPBAR, TAB_BAR_FRAME, TAB_BAR_ROW } from './layout';
import { TONE_DOT } from './tones';

/** The sidebar's navigation, and the phone's tab bar (only one shows at a time). */
export const ADMIN_NAV_LABEL = 'Club admin';
export const TAB_BAR_LABEL = 'Club admin tabs';
export const SIDEBAR_TOGGLE_LABEL = 'Toggle sidebar';

/** The Operator area's pages (operators only): a group and a More sheet section of their own. */
const OPERATOR_PAGES = PAGES.filter(isOperatorPage);
export const OPERATOR_GROUP = 'Operator';

/** The sidebar's groups (redesign spec 6.1), in PAGES order; Operator only for operators. */
const GROUPS = [
  { label: 'Club', pages: PAGES.filter((p) => !('plan' in p) && !isOperatorPage(p)) },
  // Billing is the club's plan, not the signed-in person's account (UI Director, 2026-12-11).
  { label: 'Club plan', pages: PAGES.filter((p) => 'plan' in p) },
  { label: OPERATOR_GROUP, pages: OPERATOR_PAGES, operator: true },
] as const;
/** The More sheet's list of pages; Club settings is the row under the club's own (ClubRows). */
const IN_MORE = PAGES.filter((p) => 'inMore' in p && !('clubRow' in p) && !isOperatorPage(p));
const CLUB_ROWS = PAGES.filter((p) => 'clubRow' in p);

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
  const club = useShellClub(props.api);
  const myClubs = useMyClubs(props.api);
  // Each switch to another club: the page mounts afresh on it (its own cached data, if any).
  const [switches, setSwitches] = useState(0);
  const operator = useOperator(props.api);
  const [moreOpen, setMoreOpen] = useState(false);
  // Your name (the account menu, the More sheet): the first-run name form in a Dialog.
  const [nameOpen, setNameOpen] = useState(false);
  // Delete account (the account menu, the More sheet): its confirm step in an AlertDialog.
  const [deleteOpen, setDeleteOpen] = useState(false);
  const toast = useToast();
  // The map page's surfaces' theme, while one shows (`useShellMapSurface`), for the shell round it.
  const [mapSurface, setMapSurface] = useState<ThemeName | null>(null);
  const frame: Record<string, string> = mapSurface ? { [THEME_ATTRIBUTE]: mapSurface } : {};
  const moreSheet = useId();
  // Any move to another page (a link, Back, a typed address) closes the More sheet.
  useEffect(() => {
    const close = () => setMoreOpen(false);
    window.addEventListener('hashchange', close);
    return () => window.removeEventListener('hashchange', close);
  }, []);
  const alert = club.status === 'ready' ? billingAlert(club.value.subscription) : undefined;
  const me = club.status === 'ready' ? club.value.me : null;
  const clubName = club.status === 'ready' ? club.value.club?.name : undefined;
  const noClub = club.status === 'noClub' || (club.status === 'ready' && club.value.club === null);
  const current = PAGES.find((p) => p.path === props.path);
  const currentInMore = current && 'inMore' in current ? current : undefined;
  const signOut = () => {
    setMoreOpen(false);
    props.onSignOut();
  };
  const openYourName = () => {
    setMoreOpen(false);
    setNameOpen(true);
  };
  const openDeleteAccount = () => {
    setMoreOpen(false);
    setDeleteOpen(true);
  };
  // A created, renamed, left or deleted club: the club shown and the list of clubs load again.
  const { reload: reloadClub } = club;
  const { reload: reloadClubs } = myClubs;
  const reloadShell = useCallback(() => {
    reloadClub();
    reloadClubs();
  }, [reloadClub, reloadClubs]);
  const clubs = myClubs.status === 'ready' ? myClubs.value : [];
  const shown = club.status === 'ready' ? club.value : null;
  const switcher: SwitcherState = {
    shell: shown,
    loading: club.status === 'loading' && myClubs.status === 'loading',
    clubs,
    currentId: shown?.club?.id ?? props.api.currentClubId(),
    atLimit: atClubLimit(
      clubs.map((m) => m.club),
      props.user?.userId,
    ),
    // One of the clubs listed: no call, so it works offline. Never touches a radio.
    onSwitch: (clubId) => {
      setMoreOpen(false);
      void props.api.selectClub(clubId).then(() => setSwitches((n) => n + 1));
    },
  };

  return (
    <ShellReloadContext.Provider value={reloadShell}>
      <ShellMapSurface.Provider value={setMapSurface}>
        <PortalTheme.Provider value={mapSurface}>
          <TooltipProvider>
            <SidebarProvider className="text-foreground" {...frame}>
              <a
                href="#main"
                className={cn(
                  'sr-only z-50 rounded-md bg-accent px-4 py-2 text-label text-foreground focus:not-sr-only focus:fixed focus:top-4 focus:left-4',
                  focusRing,
                )}
              >
                Skip to content
              </a>
              <Sidebar variant="inset" collapsible="icon">
                <SidebarHeader>
                  <ClubSwitcher state={switcher} />
                </SidebarHeader>
                <SidebarContent>
                  <nav aria-label={ADMIN_NAV_LABEL}>
                    {GROUPS.filter((group) => operator || !('operator' in group)).map((group) => (
                      <SidebarGroup key={group.label}>
                        <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
                        <SidebarGroupContent>
                          <SidebarMenu>
                            {group.pages.map((page) => (
                              <SidebarItem
                                key={page.path}
                                page={page}
                                current={page.path === props.path}
                                alert={page.path === 'billing' ? alert : undefined}
                              />
                            ))}
                          </SidebarMenu>
                        </SidebarGroupContent>
                      </SidebarGroup>
                    ))}
                  </nav>
                </SidebarContent>
                <SidebarFooter>
                  <AccountMenu
                    user={props.user}
                    me={me}
                    noClub={noClub}
                    onSignOut={signOut}
                    onYourName={openYourName}
                    onDeleteAccount={openDeleteAccount}
                  />
                </SidebarFooter>
              </Sidebar>
              <SidebarInset id="main" className={SHELL_INSET}>
                <Topbar clubName={clubName} page={current} />
                {/* Keyed by switch: the page mounts afresh on the club just chosen. */}
                {bleeds(current) ? (
                  <div className="flex min-h-0 flex-1 flex-col">
                    <Fragment key={switches}>{props.children}</Fragment>
                  </div>
                ) : (
                  <div className={PAGE_COLUMN}>
                    <Fragment key={switches}>{props.children}</Fragment>
                  </div>
                )}
              </SidebarInset>
              <TabBar
                path={props.path}
                alert={alert}
                currentInMore={currentInMore}
                more={{ open: moreOpen, id: moreSheet, onOpen: () => setMoreOpen(true) }}
              />
              <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
                <SheetContent id={moreSheet} side="bottom">
                  <SheetHeader>
                    <SheetTitle>{MORE_LABEL}</SheetTitle>
                  </SheetHeader>
                  <div className="grid gap-4 px-4 pb-4">
                    {/* The club first, and under it its settings (UI Director, 2026-12-11): two
                        taps from any page to the club's name field. */}
                    <section aria-labelledby={`${moreSheet}-club`} className="grid gap-1">
                      <h3
                        id={`${moreSheet}-club`}
                        className="m-0 text-section-head text-muted-foreground"
                      >
                        Club
                      </h3>
                      <ClubRows
                        state={switcher}
                        onLeave={() => setMoreOpen(false)}
                        settings={CLUB_ROWS.map((page) => (
                          <MoreLink
                            key={page.path}
                            page={page}
                            current={page.path === props.path}
                            chevron
                            onClick={() => setMoreOpen(false)}
                          />
                        ))}
                      />
                    </section>
                    <nav aria-label="More pages">
                      <ul className="m-0 grid list-none p-0">
                        {IN_MORE.map((page) => (
                          <li key={page.path}>
                            <MoreLink
                              page={page}
                              current={page.path === props.path}
                              alert={page.path === 'billing' ? alert : undefined}
                              onClick={() => setMoreOpen(false)}
                            />
                          </li>
                        ))}
                      </ul>
                    </nav>
                    {operator ? (
                      <section aria-labelledby={`${moreSheet}-operator`} className="grid gap-1">
                        <h3
                          id={`${moreSheet}-operator`}
                          className="m-0 text-section-head text-muted-foreground"
                        >
                          {OPERATOR_GROUP}
                        </h3>
                        {OPERATOR_PAGES.map((page) => (
                          <MoreLink
                            key={page.path}
                            page={page}
                            current={page.path === props.path}
                            onClick={() => setMoreOpen(false)}
                          />
                        ))}
                      </section>
                    ) : null}
                    <section aria-labelledby={`${moreSheet}-account`} className="grid gap-2">
                      <h3
                        id={`${moreSheet}-account`}
                        className="m-0 text-section-head text-muted-foreground"
                      >
                        Account
                      </h3>
                      <AccountPanel
                        user={props.user}
                        me={me}
                        onSignOut={signOut}
                        onYourName={openYourName}
                        onDeleteAccount={openDeleteAccount}
                      />
                    </section>
                  </div>
                </SheetContent>
              </Sheet>
              <DeleteAccountDialog
                api={props.api}
                open={deleteOpen}
                onOpenChange={setDeleteOpen}
                onDeleted={props.onAccountDeleted}
              />
              <NameDialog
                open={nameOpen}
                onOpenChange={setNameOpen}
                title={YOUR_NAME.title}
                description={DISPLAY_NAME_PURPOSE}
                initial={me ? { displayName: me.displayName, initials: me.initials } : undefined}
                onSave={async (profile) => {
                  await props.api.updateMyProfile(profile);
                  club.reload(); // the account menu shows the new name
                  toast({ tone: 'success', title: MEMBER_ACTIONS.nameSaved });
                }}
              />
            </SidebarProvider>
          </TooltipProvider>
        </PortalTheme.Provider>
      </ShellMapSurface.Provider>
    </ShellReloadContext.Provider>
  );
}

/** A sidebar item: 16 icon and the page's name; Billing carries its status Badge when it needs you. */
function SidebarItem(props: { page: AdminPage; current: boolean; alert?: BillingAlert }) {
  const { page, alert } = props;
  const Icon = page.icon;
  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild isActive={props.current} tooltip={page.label}>
        <a href={pageHref(page.path)}>
          <Icon aria-hidden />
          <span>
            {page.label}
            {alert ? <AlertReason alert={alert} /> : null}
          </span>
        </a>
      </SidebarMenuButton>
      {alert ? (
        <SidebarMenuBadge aria-hidden="true">
          <AlertBadge alert={alert} />
        </SidebarMenuBadge>
      ) : null}
    </SidebarMenuItem>
  );
}

/** The 48 px topbar (redesign spec 6.1): the sidebar toggle, a 16 px divider and the breadcrumb. */
function Topbar(props: { clubName: string | undefined; page: AdminPage | undefined }) {
  return (
    <header data-slot="shell-topbar" className={SHELL_TOPBAR}>
      <Tooltip>
        <TooltipTrigger asChild>
          <SidebarTrigger label={SIDEBAR_TOGGLE_LABEL} />
        </TooltipTrigger>
        <TooltipContent side="bottom">{SIDEBAR_TOGGLE_LABEL}</TooltipContent>
      </Tooltip>
      <Separator orientation="vertical" className="data-[orientation=vertical]:h-4" />
      <Breadcrumb className="min-w-0">
        <BreadcrumbList className="flex-nowrap">
          {/* The club's name leads back to My club, so My club itself shows only its own name;
              the Operator area is about no club, so it shows none. */}
          {props.clubName && props.page?.path !== PAGES[0].path && !isOperatorPage(props.page) ? (
            <>
              <BreadcrumbItem className="min-w-0">
                <BreadcrumbLink
                  href={pageHref(PAGES[0].path)}
                  className="relative hit whitespace-nowrap"
                >
                  {props.clubName}
                </BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator>/</BreadcrumbSeparator>
            </>
          ) : null}
          {props.page ? (
            <BreadcrumbItem className="min-w-0">
              <BreadcrumbPage className="truncate">{props.page.label}</BreadcrumbPage>
            </BreadcrumbItem>
          ) : null}
        </BreadcrumbList>
      </Breadcrumb>
    </header>
  );
}

/**
 * The phone's tab bar (redesign spec 6.2): 56 tall plus the home indicator's inset, on the page
 * fill with a 1 px top border; My club, Roster, Stands, Harvests and More share the width.
 */
function TabBar(props: {
  path: PagePath | null;
  alert: BillingAlert | undefined;
  currentInMore: AdminPage | undefined;
  more: { open: boolean; id: string; onOpen: () => void };
}) {
  const { alert, currentInMore } = props;
  return (
    <nav aria-label={TAB_BAR_LABEL} data-slot="shell-tab-bar" className={TAB_BAR_FRAME}>
      <ul className={TAB_BAR_ROW}>
        {TABS.map((page) => {
          const Icon = page.icon;
          const current = page.path === props.path;
          return (
            <li key={page.path}>
              <a
                className={tabClass}
                href={pageHref(page.path)}
                aria-current={current ? 'page' : undefined}
              >
                {current ? <TabMark /> : null}
                <Icon aria-hidden />
                {page.label}
              </a>
            </li>
          );
        })}
        <li>
          <button
            type="button"
            className={tabClass}
            data-current={currentInMore ? true : undefined}
            aria-haspopup="dialog"
            aria-expanded={props.more.open}
            aria-controls={props.more.id}
            onClick={props.more.onOpen}
          >
            {currentInMore ? <TabMark /> : null}
            <span className="relative">
              <MoreIcon aria-hidden />
              {alert ? (
                <span
                  aria-hidden="true"
                  className={cn(
                    'absolute -top-0.5 -right-1 size-2 rounded-full ring-2 ring-background',
                    TONE_DOT[STATUSES[BILLING_ALERT_STATUS[alert]].tone],
                  )}
                />
              ) : null}
            </span>
            {MORE_LABEL}
            {alert ? <AlertReason alert={alert} /> : null}
            {/* The current page stays named on the tab bar when it lives in More. */}
            {currentInMore ? (
              <span className="sr-only">, current page: {currentInMore.label}</span>
            ) : null}
          </button>
        </li>
      </ul>
    </nav>
  );
}

/**
 * A page in the More sheet: a 48 row with its icon and name, and Billing's Badge; Club settings
 * ends in a chevron (it opens the club's own settings, under the club's row).
 */
function MoreLink(props: {
  page: AdminPage;
  current: boolean;
  alert?: BillingAlert;
  chevron?: boolean;
  onClick: () => void;
}) {
  const { page, alert } = props;
  const Icon = page.icon;
  return (
    <a
      className={listRow}
      href={pageHref(page.path)}
      aria-current={props.current ? 'page' : undefined}
      onClick={props.onClick}
    >
      <Icon aria-hidden />
      <span className="flex-1">
        {page.label}
        {alert ? <AlertReason alert={alert} /> : null}
      </span>
      {alert ? <AlertBadge alert={alert} /> : null}
      {props.chevron ? <ChevronRight aria-hidden /> : null}
    </a>
  );
}

/** Billing's status Badge (icon and word, never colour alone): "Past due", "Ending". */
function AlertBadge(props: { alert: BillingAlert }) {
  return <StatusBadge status={BILLING_ALERT_STATUS[props.alert]} aria-hidden="true" />;
}

/** Why Billing needs you, for screen readers, read after the page's name. */
function AlertReason(props: { alert: BillingAlert }) {
  return <span className="sr-only">, {BILLING_ALERT_LABELS[props.alert]}</span>;
}
