import { THEME_LABEL, type ThemePreference } from '@huntclub/design';
import {
  ACCOUNT_DELETION,
  emailStandInName,
  LEGAL_DOCS,
  LEGAL_PATHS,
  MEMBER_ROLE_LABELS,
  type Member,
  type SignedInUser,
} from '@huntclub/shared';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@huntclub/ui/components/dropdown-menu';
import { SidebarMenu, SidebarMenuItem, useSidebar } from '@huntclub/ui/components/sidebar';
import { SidebarMenuButton } from '@huntclub/ui/components/sidebar-menu-button';
import {
  ChevronsUpDown,
  FileText,
  LogOut,
  Shield,
  UserRoundPen,
  UserRoundX,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@huntclub/ui/lib/utils';
import { ChoiceGroup } from '../components/ChoiceGroup';
import { YOUR_NAME } from '../pages/YourName';
import { THEME_OPTIONS, useThemePreference } from '../theme/useThemePreference';
import { ADMIN_TITLE } from '../title';
import { IdentityShape } from './IdentityShape';
import { InitialsAvatar } from './InitialsAvatar';
import { listRow } from './listRow';

/** The account button's word, for screen readers (the name beside it may be hidden). */
export const ACCOUNT_LABEL = 'Account';

/** Privacy and Terms: in the account menu and the phone's More sheet. */
const LEGAL_LINKS: readonly { label: string; href: string; icon: LucideIcon }[] = [
  { label: LEGAL_DOCS.privacy.title, href: LEGAL_PATHS.privacy, icon: Shield },
  { label: LEGAL_DOCS.terms.title, href: LEGAL_PATHS.terms, icon: FileText },
];
const SIGN_OUT = 'Sign out';

/** Who is signed in: the account, and their membership of the club when there is one. */
export interface AccountProps {
  user: SignedInUser | undefined;
  me: (Pick<Member, 'displayName' | 'initials'> & Partial<Pick<Member, 'role'>>) | null;
  /** Signed in with no club yet: the account row says so, never "Club admin". */
  noClub?: boolean;
  /** The membership is still loading (/me): the row's place is held, never a guessed role. */
  loading?: boolean;
  onSignOut: () => void;
  /** Opens Your name (the first-run name form, in a Dialog); only with a club membership. */
  onYourName?: (() => void) | undefined;
  /** Opens Delete account (DeleteAccountDialog): last, under Sign out. */
  onDeleteAccount?: (() => void) | undefined;
}

/**
 * How the account is named: the member's saved name and initials in the club. With no club yet,
 * the avatar's initials come from the email's stand-in by the shared rule (emailStandInName),
 * never a name made up from the email, and only the email is written.
 */
export function accountIdentity(props: Pick<AccountProps, 'user' | 'me'>): {
  name: string | undefined;
  avatar: { name: string; initials?: string };
} {
  if (props.me) {
    return {
      name: props.me.displayName,
      avatar: { name: props.me.displayName, initials: props.me.initials },
    };
  }
  const email = props.user?.email;
  return { name: undefined, avatar: { name: email ? emailStandInName(email) : '' } };
}

/** Said under the account's name with no club yet (UI Director, 2026-12-11). */
export const NO_CLUB_YET = 'No club yet';

/** The account row's second line: the person's part in the club, or that there is none yet. */
export function accountRole(props: Pick<AccountProps, 'me' | 'noClub'>): string {
  if (props.noClub) return NO_CLUB_YET;
  const role = props.me?.role;
  return role && role !== 'admin' ? MEMBER_ROLE_LABELS[role] : ADMIN_TITLE;
}

/** The avatar with the name (or the email) over a second line: the account row and the menus. */
function Who(props: Pick<AccountProps, 'user' | 'me' | 'noClub'> & { second: 'role' | 'email' }) {
  const { name, avatar } = accountIdentity(props);
  const email = props.user?.email;
  const first = name ?? email;
  const second = props.second === 'role' ? accountRole(props) : name ? email : undefined;
  return (
    <>
      <InitialsAvatar {...avatar} />
      <span className="grid min-w-0 flex-1 text-left">
        {first ? <span className="truncate text-label font-semibold">{first}</span> : null}
        {second ? (
          <span
            className="truncate text-small text-muted-foreground"
            aria-hidden={props.second === 'role' ? true : undefined}
          >
            {second}
          </span>
        ) : null}
      </span>
    </>
  );
}

/**
 * The sidebar's footer (redesign spec 6.1): the account row (48 tall, round 32 avatar, name
 * 14/600, "Club admin", "Member" or "No club yet" 13 muted) opening the account menu: who is
 * signed in, Theme (System / Dark / Light), Your name, Privacy, Terms, Sign out and Delete
 * account. Sign out and Delete account live only here and in the phone's More sheet.
 */
export function AccountMenu(props: AccountProps) {
  const { state } = useSidebar();
  if (props.loading) return <IdentityShape shape="round" />;
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton size="lg" className="text-foreground data-[state=open]:bg-accent">
              <span className="sr-only">{ACCOUNT_LABEL} </span>
              <Who user={props.user} me={props.me} noClub={props.noClub} second="role" />
              <ChevronsUpDown className="text-muted-foreground group-data-[collapsible=icon]:hidden" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side={state === 'collapsed' ? 'right' : 'top'}
            align="end"
            className="w-(--radix-dropdown-menu-trigger-width) min-w-60"
          >
            <DropdownMenuLabel className="flex items-center gap-2 text-foreground">
              <Who user={props.user} me={props.me} second="email" />
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {props.me && props.onYourName ? <YourNameMenuItem onSelect={props.onYourName} /> : null}
            <ThemeMenuItems />
            <DropdownMenuSeparator />
            {LEGAL_LINKS.map(({ label, href, icon: Icon }) => (
              <DropdownMenuItem key={label} asChild>
                <a href={href} className="text-foreground no-underline">
                  <Icon aria-hidden />
                  {label}
                </a>
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <SignOutMenuItems onSignOut={props.onSignOut} onDeleteAccount={props.onDeleteAccount} />
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

/** Your name, over the menu's Theme. */
function YourNameMenuItem(props: { onSelect: () => void }) {
  return (
    <>
      <DropdownMenuItem onSelect={props.onSelect}>
        <UserRoundPen aria-hidden />
        {YOUR_NAME.title}
      </DropdownMenuItem>
      <DropdownMenuSeparator />
    </>
  );
}

/** The account menu's Theme: System / Dark / Light as radio items. */
function ThemeMenuItems() {
  const [theme, setTheme] = useThemePreference();
  return (
    <>
      <DropdownMenuLabel>{THEME_LABEL}</DropdownMenuLabel>
      <DropdownMenuRadioGroup
        aria-label={THEME_LABEL}
        value={theme}
        onValueChange={(next) => setTheme(next as ThemePreference)}
      >
        {THEME_OPTIONS.map(({ value, label, icon: Icon }) => (
          <DropdownMenuRadioItem key={value} value={value}>
            {Icon ? <Icon aria-hidden /> : null}
            {label}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
    </>
  );
}

/** Sign out, and Delete account where it is offered. */
function SignOutMenuItems(props: Pick<AccountProps, 'onSignOut' | 'onDeleteAccount'>) {
  return (
    <>
      <DropdownMenuItem onSelect={props.onSignOut}>
        <LogOut aria-hidden />
        {SIGN_OUT}
      </DropdownMenuItem>
      {props.onDeleteAccount ? (
        <DropdownMenuItem variant="destructive" onSelect={props.onDeleteAccount}>
          <UserRoundX aria-hidden />
          {ACCOUNT_DELETION.action}
        </DropdownMenuItem>
      ) : null}
    </>
  );
}

/**
 * The account in the phone's More sheet: who is signed in, Your name, the same Theme choice (rows
 * 48 tall), Privacy, Terms, Sign out and Delete account.
 */
export function AccountPanel(props: AccountProps) {
  return (
    <div className="grid gap-4">
      {props.me || props.user?.email ? (
        <p className="m-0 flex items-center gap-3">
          <Who user={props.user} me={props.me} second="email" />
        </p>
      ) : null}
      {props.me && props.onYourName ? (
        <button type="button" className={listRow} onClick={props.onYourName}>
          <UserRoundPen aria-hidden />
          {YOUR_NAME.title}
        </button>
      ) : null}
      <ThemeChoice />
      <ul className="m-0 grid list-none gap-0 border-t border-border p-0 pt-2">
        {LEGAL_LINKS.map(({ label, href, icon: Icon }) => (
          <li key={label}>
            <a className={listRow} href={href}>
              <Icon aria-hidden />
              {label}
            </a>
          </li>
        ))}
        <li>
          <button type="button" className={listRow} onClick={props.onSignOut}>
            <LogOut aria-hidden />
            {SIGN_OUT}
          </button>
        </li>
        {props.onDeleteAccount ? (
          <li>
            <button
              type="button"
              className={cn(listRow, 'text-destructive [&_svg]:text-destructive')}
              onClick={props.onDeleteAccount}
            >
              <UserRoundX aria-hidden />
              {ACCOUNT_DELETION.action}
            </button>
          </li>
        ) : null}
      </ul>
    </div>
  );
}

/** Theme: System / Dark / Light as rows 48 tall (the More sheet, the UI kit page). */
export function ThemeChoice() {
  const [theme, setTheme] = useThemePreference();
  return (
    <ChoiceGroup<ThemePreference>
      label={THEME_LABEL}
      choices={THEME_OPTIONS}
      value={theme}
      onChange={setTheme}
    />
  );
}
