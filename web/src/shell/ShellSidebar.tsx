// The shell's sidebar beside the page (SIDEBAR_MEDIA): the club switcher on top, the pages in
// their groups, and the account at the bottom.
import { CLUB_SWITCHER } from '@huntclub/shared';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuItem,
} from '@huntclub/ui/components/sidebar';
import { SidebarMenuButton } from '@huntclub/ui/components/sidebar-menu-button';
import type { BillingAlert } from '../billingStatus';
import { AccountMenu, type AccountProps } from './Account';
import { AlertBadge, AlertReason } from './billingAlertMarks';
import { ClubSwitcher } from './ClubSwitcher';
import type { SwitcherState } from './clubIdentity';
import { pageHref, type AdminPage, type PagePath } from './routes';
import { ADMIN_NAV_LABEL, GROUPS } from './shellNav';

export function ShellSidebar(props: {
  switcher: SwitcherState;
  /** Operators also see the Operator group. */
  operator: boolean;
  path: PagePath | null;
  alert: BillingAlert | undefined;
  account: AccountProps;
}) {
  return (
    <Sidebar variant="inset" collapsible="icon">
      <SidebarHeader>
        {/* A landmark of its own, so the switcher (or Create club) is never outside one. */}
        <nav aria-label={CLUB_SWITCHER.clubs}>
          <ClubSwitcher state={props.switcher} />
        </nav>
      </SidebarHeader>
      <SidebarContent>
        <nav aria-label={ADMIN_NAV_LABEL}>
          {GROUPS.filter((group) => props.operator || !('operator' in group)).map((group) => (
            <SidebarGroup key={group.label}>
              <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {group.pages.map((page) => (
                    <SidebarItem
                      key={page.path}
                      page={page}
                      current={page.path === props.path}
                      alert={page.path === 'billing' ? props.alert : undefined}
                    />
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          ))}
        </nav>
      </SidebarContent>
      <SidebarFooter>
        <AccountMenu {...props.account} />
      </SidebarFooter>
    </Sidebar>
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
