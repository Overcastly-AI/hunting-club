import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@huntclub/ui/components/breadcrumb';
import { Separator } from '@huntclub/ui/components/separator';
import { SidebarTrigger } from '@huntclub/ui/components/sidebar';
import { Tooltip, TooltipContent, TooltipTrigger } from '@huntclub/ui/components/tooltip';
import { SHELL_TOPBAR } from './layout';
import { isOperatorPage, PAGES, pageHref, type AdminPage } from './routes';
import { SIDEBAR_TOGGLE_LABEL } from './shellNav';

/** The 48 px topbar (redesign spec 6.1): the sidebar toggle, a 16 px divider and the breadcrumb. */
export function Topbar(props: { clubName: string | undefined; page: AdminPage | undefined }) {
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
