import { THEME_LABEL, type ThemePreference } from '@huntclub/design';
import { emailStandInName, LEGAL_PATHS, type Member, type SignedInUser } from '@huntclub/shared';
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
import { Label } from '@huntclub/ui/components/label';
import { RadioGroup, RadioGroupItem } from '@huntclub/ui/components/radio-group';
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@huntclub/ui/components/sidebar';
import { ChevronsUpDown, FileText, LogOut, Shield, type LucideIcon } from 'lucide-react';
import { useId } from 'react';
import { THEME_OPTIONS, useThemePreference } from '../components/ui';
import { ADMIN_TITLE } from '../title';
import { InitialsAvatar } from './InitialsAvatar';
import { listRow } from './listRow';

/** The account button's word, for screen readers (the name beside it may be hidden). */
export const ACCOUNT_LABEL = 'Account';

/** Privacy and Terms: in the account menu and the phone's More sheet. */
const LEGAL_LINKS: readonly { label: string; href: string; icon: LucideIcon }[] = [
  { label: 'Privacy', href: LEGAL_PATHS.privacy, icon: Shield },
  { label: 'Terms', href: LEGAL_PATHS.terms, icon: FileText },
];
const SIGN_OUT = 'Sign out';

/** Who is signed in: the account, and their membership of the club when there is one. */
export interface AccountProps {
  user: SignedInUser | undefined;
  me: Pick<Member, 'displayName' | 'initials'> | null;
  onSignOut: () => void;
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

/** The avatar with the name (or the email) over a second line: the account row and the menus. */
function Who(props: Pick<AccountProps, 'user' | 'me'> & { second: 'role' | 'email' }) {
  const { name, avatar } = accountIdentity(props);
  const email = props.user?.email;
  const first = name ?? email;
  const second = props.second === 'role' ? ADMIN_TITLE : name ? email : undefined;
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
 * 14/600, "Club admin" 13 muted) opening the account menu: who is signed in, Theme (System /
 * Dark / Light), Privacy, Terms and Sign out. Sign out lives only here and in the phone's More
 * sheet.
 */
export function AccountMenu(props: AccountProps) {
  const { state } = useSidebar();
  const [theme, setTheme] = useThemePreference();
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton size="lg" className="text-foreground data-[state=open]:bg-accent">
              <span className="sr-only">{ACCOUNT_LABEL} </span>
              <Who user={props.user} me={props.me} second="role" />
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
            <DropdownMenuItem onSelect={props.onSignOut}>
              <LogOut aria-hidden />
              {SIGN_OUT}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

/**
 * The account in the phone's More sheet: who is signed in, the same Theme choice (rows 48 tall),
 * Privacy, Terms and Sign out.
 */
export function AccountPanel(props: AccountProps) {
  const [theme, setTheme] = useThemePreference();
  const id = useId();
  return (
    <div className="grid gap-4">
      {props.me || props.user?.email ? (
        <p className="m-0 flex items-center gap-3">
          <Who user={props.user} me={props.me} second="email" />
        </p>
      ) : null}
      <div className="grid gap-1">
        <p id={`${id}-theme`} className="m-0 text-section-head text-muted-foreground">
          {THEME_LABEL}
        </p>
        <RadioGroup
          aria-labelledby={`${id}-theme`}
          value={theme}
          onValueChange={(next) => setTheme(next as ThemePreference)}
          className="gap-0"
        >
          {THEME_OPTIONS.map(({ value, label, icon: Icon }) => (
            <div key={value} className="flex h-list-row items-center gap-3 px-2">
              <RadioGroupItem value={value} id={`${id}-${value}`} />
              <Label htmlFor={`${id}-${value}`} className="flex-1 gap-3 self-stretch">
                {Icon ? <Icon aria-hidden className="size-icon text-muted-foreground" /> : null}
                {label}
              </Label>
            </div>
          ))}
        </RadioGroup>
      </div>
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
      </ul>
    </div>
  );
}
