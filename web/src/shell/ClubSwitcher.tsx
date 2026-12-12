import { CLUB_SETTINGS, CLUB_SWITCHER, CREATE_CLUB, type MyClub } from '@huntclub/shared';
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
import { Check, ChevronsUpDown, CreditCard, PenLine, Plus, Settings } from 'lucide-react';
import { useId } from 'react';
import { editOnMyClub } from '../map/editIntent';
import {
  ClubIdentity,
  ClubLimit,
  MemberClub,
  otherClubs,
  roleIn,
  ShownMark,
  shownClub,
  shownFirst,
  type ShownClub,
  type SwitcherState,
} from './clubIdentity';
import { HOME_PATH, pageHref } from './routes';

/** The switcher's name for screen readers: "Switch club: Oak Ridge Hunt Club". */
export const CLUB_LABEL = CLUB_SWITCHER.label;

/** The switcher menu's parts (UI Director, 2026-12-11; job A19), in their order. */
export const SWITCHER_MENU = {
  clubs: CLUB_SWITCHER.clubs,
  settings: CLUB_SETTINGS.title,
  propertyLine: CLUB_SETTINGS.editPropertyLine,
  billing: ADMIN_PAGES.billing,
  createAnother: CLUB_SWITCHER.createAnother,
} as const;

/** A switcher menu row: 36 tall beside the sidebar (the sidebar's own rows), 48 on touch. */
const switcherItem = 'min-h-sidebar-item text-foreground no-underline';

/**
 * The sidebar's header (redesign spec 6.1; job A19): the club switcher, 48 tall, opening a menu
 * of every club the account is in with the person's role in it (SwitcherMenu). With no club yet
 * it is "Create club", to My club's form.
 */
export function ClubSwitcher(props: { state: SwitcherState }) {
  const { state } = props;
  if (state.loading)
    return (
      <div className="flex h-12 items-center gap-2 px-2" aria-hidden="true">
        <Skeleton className="size-8 shrink-0 rounded-md" />
        <Skeleton className="h-4 flex-1 group-data-[collapsible=icon]:hidden" />
      </div>
    );
  const shown = shownClub(state);
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        {shown ? (
          <SwitcherMenu state={state} shown={shown} />
        ) : (
          <SidebarMenuButton
            asChild
            size="lg"
            tooltip={CREATE_CLUB.action}
            className="text-foreground"
          >
            <a href={pageHref(HOME_PATH)}>
              <Plus aria-hidden />
              <span>{CREATE_CLUB.action}</span>
            </a>
          </SidebarMenuButton>
        )}
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

/**
 * The switcher and its menu, 240 wide at least: the account's clubs (the one shown checked, a row
 * to My club; another one becomes the one shown, kept on this device, and never touches a radio),
 * the shown club's own places to change it (Club settings; an admin's Edit property line and
 * Billing), then Create another club, or, once the account made CLUBS_PER_USER_MAX of its clubs,
 * why not (also the menu's description).
 */
function SwitcherMenu(props: { state: SwitcherState; shown: ShownClub }) {
  const { state, shown } = props;
  const { state: sidebar } = useSidebar();
  const limitId = useId();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <SidebarMenuButton size="lg" className="data-[state=open]:bg-accent">
          <span className="sr-only">{CLUB_LABEL}: </span>
          <ClubIdentity
            club={shown.club}
            first={shownFirst(state, shown)}
            plan={shown.subscription}
          />
          <ChevronsUpDown className="text-muted-foreground group-data-[collapsible=icon]:hidden" />
        </SidebarMenuButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side={sidebar === 'collapsed' ? 'right' : 'bottom'}
        align="start"
        className="w-(--radix-dropdown-menu-trigger-width) min-w-60"
        {...(state.atLimit ? { 'aria-describedby': limitId } : {})}
      >
        <DropdownMenuLabel>{SWITCHER_MENU.clubs}</DropdownMenuLabel>
        <ShownItem state={state} shown={shown} />
        {otherClubs(state, shown).map((mine) => (
          <DropdownMenuItem
            key={mine.club.id}
            className={switcherItem}
            onSelect={() => state.onSwitch(mine.club.id)}
          >
            <MemberClub mine={mine} />
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <ClubPlaces admin={roleIn(state, shown.club.id) === 'admin'} />
        <DropdownMenuSeparator />
        <CreateItem atLimit={state.atLimit} limitId={limitId} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Create another club, or why the account may make no more. */
function CreateItem(props: { atLimit: boolean; limitId: string }) {
  if (props.atLimit) return <ClubLimit id={props.limitId} className="px-2 py-2" />;
  return (
    <DropdownMenuItem className={switcherItem} onSelect={() => editOnMyClub({ kind: 'newClub' })}>
      <Plus aria-hidden />
      {SWITCHER_MENU.createAnother}
    </DropdownMenuItem>
  );
}

/** The club shown now, first in the list and checked: a row to My club. */
function ShownItem(props: { state: SwitcherState; shown: ShownClub }) {
  const { state, shown } = props;
  // Listed with the person's role; just created and not listed yet, as the shell loaded it.
  const listed = state.clubs.find((m) => m.club.id === shown.club.id);
  const me = state.shell?.me;
  const mine: MyClub | null = listed ?? (me ? { club: shown.club, membership: me } : null);
  return (
    <DropdownMenuItem asChild>
      <a href={pageHref(HOME_PATH)} aria-current="true" className={switcherItem}>
        {mine ? <MemberClub mine={mine} /> : <ClubIdentity club={shown.club} first={null} />}
        <Check aria-hidden className="text-foreground" />
        <ShownMark />
      </a>
    </DropdownMenuItem>
  );
}

/** The club's own places: Club settings for everyone; Edit property line and Billing for admins. */
function ClubPlaces(props: { admin: boolean }) {
  return (
    <>
      <DropdownMenuItem asChild>
        <a href={pageHref('settings')} className={switcherItem}>
          <Settings aria-hidden />
          {SWITCHER_MENU.settings}
        </a>
      </DropdownMenuItem>
      {props.admin ? (
        <>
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
        </>
      ) : null}
    </>
  );
}
