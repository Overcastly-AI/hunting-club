import type { SignedInUser } from '@huntclub/shared';
import { Badge } from '@huntclub/ui/components/badge';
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
import { focusRing } from '@huntclub/ui/lib/styles';
import { cn } from '@huntclub/ui/lib/utils';
import { Ellipsis } from 'lucide-react';
import { useEffect, useId, useState, type ReactNode } from 'react';
import type { ClubApi } from '../api/types';
import {
  BILLING_ALERT_LABELS,
  BILLING_ALERT_STATUS,
  billingAlert,
  type BillingAlert,
} from '../billingStatus';
import { STATUSES } from '../components/ui';
import { AccountMenu, AccountPanel } from './Account';
import { ClubRow, ClubSwitcher } from './ClubSwitcher';
import { listRow } from './listRow';
import { PAGES, pageHref, type AdminPage, type PagePath } from './routes';
import { ShellReloadContext, useShellClub } from './shellClub';
import { TONE_BADGE, TONE_DOT } from './tones';

/** The sidebar's navigation, and the phone's tab bar (only one shows at a time). */
export const ADMIN_NAV_LABEL = 'Club admin';
export const TAB_BAR_LABEL = 'Club admin tabs';
/** The phone tab bar's last slot, which opens the More sheet. */
export const MORE_LABEL = 'More';
export const SIDEBAR_TOGGLE_LABEL = 'Toggle sidebar';

/** The sidebar's groups (redesign spec 6.1), in PAGES order. */
const GROUPS = [
  { label: 'Club', pages: PAGES.filter((p) => !('account' in p)) },
  { label: 'Account', pages: PAGES.filter((p) => 'account' in p) },
] as const;
const TABS = PAGES.filter((p) => !('inMore' in p));
const IN_MORE = PAGES.filter((p) => 'inMore' in p);

/**
 * The signed-in admin's frame (redesign spec 6.1, 6.2). Beside the sidebar (SIDEBAR_MEDIA, the
 * `docked:` variant): shadcn's Sidebar, variant `inset`, collapsible to its 48 icon rail (open on
 * a desktop, the rail on a tablet), with the club switcher on top and the account at the bottom;
 * the page sits in a rounded inset with a 1 px border, under a 48 px topbar (sidebar toggle and
 * breadcrumb) on every page but My club. On a phone either way up: no sidebar and no top bar,
 * the bottom tab bar (My club, Roster, Stands, Harvests, More), and the More sheet with the
 * other pages, the club and the account. Pages are at most 1152 px wide with 24 px gutters (16
 * on a phone), except where the map is the page (`bleed`), which fills the inset.
 */
export function Shell(props: {
  api: ClubApi;
  user: SignedInUser | undefined;
  /** The page shown, or null for Page not found. */
  path: PagePath | null;
  onSignOut: () => void;
  children: ReactNode;
}) {
  const club = useShellClub(props.api);
  const [moreOpen, setMoreOpen] = useState(false);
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
  const current = PAGES.find((p) => p.path === props.path);
  const currentInMore = current && 'inMore' in current ? current : undefined;
  const topbar = !(current && 'noTopbar' in current);
  const signOut = () => {
    setMoreOpen(false);
    props.onSignOut();
  };

  return (
    <ShellReloadContext.Provider value={club.reload}>
      <TooltipProvider>
        <SidebarProvider>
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
              <ClubSwitcher state={club} />
            </SidebarHeader>
            <SidebarContent>
              <nav aria-label={ADMIN_NAV_LABEL}>
                {GROUPS.map((group) => (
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
              <AccountMenu user={props.user} me={me} onSignOut={signOut} />
            </SidebarFooter>
          </Sidebar>
          <SidebarInset
            id="main"
            className={cn(
              // A phone: clear of the notch, the home indicator and the tab bar.
              'pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[calc(var(--ui-tab-bar)+env(safe-area-inset-bottom))] pl-[env(safe-area-inset-left)] docked:p-0',
              '[--shell-view-height:calc(100dvh-var(--ui-tab-bar)-env(safe-area-inset-top)-env(safe-area-inset-bottom))]',
              topbar
                ? 'docked:[--shell-view-height:calc(100dvh-var(--spacing)*16-2px)]'
                : 'docked:[--shell-view-height:calc(100dvh-var(--spacing)*4-2px)]',
            )}
          >
            {topbar ? <Topbar clubName={clubName} page={current} /> : null}
            {current && 'bleed' in current ? (
              <div className="flex min-h-0 flex-1 flex-col">{props.children}</div>
            ) : (
              <div className="mx-auto w-full max-w-6xl px-4 pb-10 docked:px-6">
                {props.children}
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
                <section aria-labelledby={`${moreSheet}-club`} className="grid gap-1">
                  <h3
                    id={`${moreSheet}-club`}
                    className="m-0 text-section-head text-muted-foreground"
                  >
                    Club
                  </h3>
                  <ClubRow state={club} />
                </section>
                <section aria-labelledby={`${moreSheet}-account`} className="grid gap-2">
                  <h3
                    id={`${moreSheet}-account`}
                    className="m-0 text-section-head text-muted-foreground"
                  >
                    Account
                  </h3>
                  <AccountPanel user={props.user} me={me} onSignOut={signOut} />
                </section>
              </div>
            </SheetContent>
          </Sheet>
        </SidebarProvider>
      </TooltipProvider>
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
        <a href={pageHref(page.path as PagePath)}>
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
    <header
      data-slot="shell-topbar"
      className="hidden h-12 shrink-0 items-center gap-2 border-b border-border px-3 docked:flex"
    >
      <Tooltip>
        <TooltipTrigger asChild>
          <SidebarTrigger label={SIDEBAR_TOGGLE_LABEL} />
        </TooltipTrigger>
        <TooltipContent side="bottom">{SIDEBAR_TOGGLE_LABEL}</TooltipContent>
      </Tooltip>
      <Separator orientation="vertical" className="data-[orientation=vertical]:h-4" />
      <Breadcrumb className="min-w-0">
        <BreadcrumbList className="flex-nowrap">
          {props.clubName ? (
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

/** A tab: 20 icon over its 13/500 word, the current one in the foreground with a 24 x 2 mark on top. */
const tab = cn(
  'relative flex h-full w-full flex-col items-center justify-center gap-0.5 border-0 bg-transparent px-0.5 text-tab-label whitespace-nowrap text-muted-foreground no-underline aria-[current=page]:text-foreground data-[current=true]:text-foreground [&_svg]:size-icon',
  focusRing,
);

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
    <nav
      aria-label={TAB_BAR_LABEL}
      data-slot="shell-tab-bar"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-background pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] docked:hidden"
    >
      <ul className="m-0 grid h-tab-bar list-none grid-cols-5 p-0">
        {TABS.map((page) => {
          const Icon = page.icon;
          const current = page.path === props.path;
          return (
            <li key={page.path}>
              <a
                className={tab}
                href={pageHref(page.path)}
                aria-current={current ? 'page' : undefined}
              >
                {current ? <TabMark /> : null}
                <Icon aria-hidden />
                {'shortLabel' in page ? page.shortLabel : page.label}
              </a>
            </li>
          );
        })}
        <li>
          <button
            type="button"
            className={tab}
            data-current={currentInMore ? true : undefined}
            aria-haspopup="dialog"
            aria-expanded={props.more.open}
            aria-controls={props.more.id}
            onClick={props.more.onOpen}
          >
            {currentInMore ? <TabMark /> : null}
            <span className="relative">
              <Ellipsis aria-hidden />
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

/** The current tab's 24 x 2 mark along the bar's top edge. */
function TabMark() {
  return (
    <span
      aria-hidden="true"
      className="absolute top-0 left-1/2 h-0.5 w-6 -translate-x-1/2 rounded-b-sm bg-foreground"
    />
  );
}

/** A page in the More sheet: a 48 row with its icon and name, and Billing's Badge. */
function MoreLink(props: {
  page: AdminPage;
  current: boolean;
  alert?: BillingAlert;
  onClick: () => void;
}) {
  const { page, alert } = props;
  const Icon = page.icon;
  return (
    <a
      className={listRow}
      href={pageHref(page.path as PagePath)}
      aria-current={props.current ? 'page' : undefined}
      onClick={props.onClick}
    >
      <Icon aria-hidden />
      <span className="flex-1">
        {page.label}
        {alert ? <AlertReason alert={alert} /> : null}
      </span>
      {alert ? <AlertBadge alert={alert} /> : null}
    </a>
  );
}

/** Billing's status Badge (icon and word, never colour alone): "Past due", "Ending". */
function AlertBadge(props: { alert: BillingAlert }) {
  const { tone, icon: Icon, label } = STATUSES[BILLING_ALERT_STATUS[props.alert]];
  return (
    <Badge variant={TONE_BADGE[tone]} aria-hidden="true">
      <Icon aria-hidden />
      {label}
    </Badge>
  );
}

/** Why Billing needs you, for screen readers, read after the page's name. */
function AlertReason(props: { alert: BillingAlert }) {
  return <span className="sr-only">, {BILLING_ALERT_LABELS[props.alert]}</span>;
}
