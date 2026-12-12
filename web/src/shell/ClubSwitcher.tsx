import { joinMeta } from '@huntclub/design';
import { CLUB_SETTINGS, formatAcres } from '@huntclub/shared';
import { ADMIN_PAGES } from '@huntclub/shared/app';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@huntclub/ui/components/dropdown-menu';
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@huntclub/ui/components/sidebar';
import { Skeleton } from '@huntclub/ui/components/skeleton';
import { cn } from '@huntclub/ui/lib/utils';
import { Check, ChevronsUpDown, CreditCard, PenLine, Plus, Settings } from 'lucide-react';
import { clubStatus } from '../billingStatus';
import type { AsyncResult } from '../components/useAsync';
import { STATUSES } from '../components/StatusBadge';
import { InitialsAvatar } from './InitialsAvatar';
import { listRow } from './listRow';
import { TONE_DOT } from './tones';
import { editOnMyClub } from '../map/editIntent';
import { HOME_PATH, pageHref } from './routes';
import type { ShellClub } from './shellClub';

/** The switcher's name for screen readers: "Club: Oak Ridge Hunt Club". */
export const CLUB_LABEL = 'Club';
export const CREATE_CLUB = 'Create club';

/** The switcher menu's actions under the clubs (UI Director, 2026-12-11), in their order. */
export const SWITCHER_MENU = {
  clubs: 'Your clubs',
  settings: CLUB_SETTINGS.title,
  propertyLine: CLUB_SETTINGS.editPropertyLine,
  billing: ADMIN_PAGES.billing,
  createAnother: CLUB_SETTINGS.createAnother,
} as const;

/** A switcher menu row: 36 tall beside the sidebar (the sidebar's own rows), 48 on touch. */
const switcherItem = 'min-h-sidebar-item text-foreground no-underline';

/**
 * The club as the shell names it: a square avatar with its initials and a status dot (Trial,
 * Active, Past due), its name (14/600) and a tabular second line: "Trial · 640 acres".
 */
function ClubIdentity(props: { value: WithClub }) {
  const { club, subscription } = props.value;
  const status = clubStatus(subscription);
  const facts = joinMeta([
    status ? STATUSES[status].label : null,
    club.acreage === undefined ? null : formatAcres(club.acreage),
  ]);
  return (
    <>
      <InitialsAvatar name={club.name} shape="square">
        {status ? (
          <span
            data-slot="club-status-dot"
            className={cn(
              'absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-sidebar',
              TONE_DOT[STATUSES[status].tone],
            )}
          />
        ) : null}
      </InitialsAvatar>
      <span className="grid min-w-0 flex-1 text-left">
        <span className="truncate text-label font-semibold text-foreground">{club.name}</span>
        {facts ? (
          <span className="truncate text-small text-muted-foreground tabular-nums">{facts}</span>
        ) : null}
      </span>
    </>
  );
}

type WithClub = ShellClub & { club: NonNullable<ShellClub['club']> };
const hasClub = (
  state: AsyncResult<ShellClub>,
): state is AsyncResult<ShellClub> & { status: 'ready'; value: WithClub } =>
  state.status === 'ready' && state.value.club !== null;

/**
 * The sidebar's header (redesign spec 6.1): the club switcher, 48 tall, opening a menu of the
 * admin's clubs (the one they run, checked), then the club's own places to change it (Club
 * settings, Edit property line, Billing) and Create another club, 240 wide at least. The admin
 * runs one club (the first they administer), so it lists that one; with no club yet it is
 * "Create club".
 */
export function ClubSwitcher(props: { state: AsyncResult<ShellClub> }) {
  const { state } = props;
  const { state: sidebar } = useSidebar();
  if (state.status === 'loading')
    return (
      <div className="flex h-12 items-center gap-2 px-2" aria-hidden="true">
        <Skeleton className="size-8 shrink-0 rounded-md" />
        <Skeleton className="h-4 flex-1 group-data-[collapsible=icon]:hidden" />
      </div>
    );
  if (state.status === 'ready' && !state.value.club)
    return (
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuButton asChild size="lg" tooltip={CREATE_CLUB} className="text-foreground">
            <a href={pageHref(HOME_PATH)}>
              <Plus aria-hidden />
              <span>{CREATE_CLUB}</span>
            </a>
          </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
    );
  if (!hasClub(state)) return <div className="h-12" />;
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton size="lg" className="data-[state=open]:bg-accent">
              <span className="sr-only">{CLUB_LABEL}: </span>
              <ClubIdentity value={state.value} />
              <ChevronsUpDown className="text-muted-foreground group-data-[collapsible=icon]:hidden" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side={sidebar === 'collapsed' ? 'right' : 'bottom'}
            align="start"
            className="w-(--radix-dropdown-menu-trigger-width) min-w-60"
          >
            <DropdownMenuLabel>{SWITCHER_MENU.clubs}</DropdownMenuLabel>
            <DropdownMenuItem asChild>
              <a href={pageHref(HOME_PATH)} aria-current="true" className={switcherItem}>
                <ClubIdentity value={state.value} />
                <Check aria-hidden className="text-foreground" />
              </a>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <a href={pageHref('settings')} className={switcherItem}>
                <Settings aria-hidden />
                {SWITCHER_MENU.settings}
              </a>
            </DropdownMenuItem>
            <DropdownMenuItem
              className={switcherItem}
              onSelect={() => editOnMyClub({ kind: 'property', id: null })}
            >
              <PenLine aria-hidden />
              {SWITCHER_MENU.propertyLine}
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <a href={pageHref('billing')} className={switcherItem}>
                <CreditCard aria-hidden />
                {SWITCHER_MENU.billing}
              </a>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className={switcherItem}
              onSelect={() => editOnMyClub({ kind: 'newClub' })}
            >
              <Plus aria-hidden />
              {SWITCHER_MENU.createAnother}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

/** The club in the phone's More sheet: the same identity as the switcher, a row to My club. */
export function ClubRow(props: { state: AsyncResult<ShellClub> }) {
  const { state } = props;
  if (state.status === 'ready' && !state.value.club)
    return (
      <a className={listRow} href={pageHref(HOME_PATH)}>
        <Plus aria-hidden />
        {CREATE_CLUB}
      </a>
    );
  if (!hasClub(state)) return null;
  return (
    <a className={cn(listRow, 'h-auto min-h-list-row py-2')} href={pageHref(HOME_PATH)}>
      <span className="sr-only">{CLUB_LABEL}: </span>
      <ClubIdentity value={state.value} />
    </a>
  );
}
