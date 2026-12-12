import { Skeleton } from '@huntclub/ui/components/skeleton';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarInset,
  SidebarProvider,
} from '@huntclub/ui/components/sidebar';
import { Loading } from '../components/Loading';
import { IdentityShape } from './IdentityShape';
import { PAGE_COLUMN, SHELL_INSET, SHELL_TOPBAR, TAB_BAR_FRAME, TAB_BAR_ROW } from './layout';
import { bleeds, currentPath, PAGES, type PagePath } from './routes';
import { MORE_LABEL, MoreIcon, TabMark, TABS, tabClass } from './tabBar';

/**
 * The signed-in shell before its code or the session has loaded (a kept session restoring): the
 * sidebar and topbar beside the sidebar, the tab bar on a phone with its real icons and words
 * (the tab bar's own pieces, tabBar.tsx), and the page's own placeholder in the inset, all in
 * the Shell's frame. A cold load of My club then goes straight from this to the club, never
 * through a bare stub (UI review 2026-12-09). Its shapes wait the one run delay (Loading); the
 * frame is the page's own and shows at once. The build also writes it into index.html for each
 * page (`path`), as the page's first paint (firstPaintBuild.tsx).
 */
export function ShellSkeleton(props: { path?: PagePath | null }) {
  const path = props.path === undefined ? currentPath() : props.path;
  const page = PAGES.find((p) => p.path === path);
  const loading = <Loading layout={page?.skeleton} heading padded={false} />;
  const inMore = page !== undefined && 'inMore' in page;
  return (
    <SidebarProvider data-slot="shell-skeleton">
      <Sidebar variant="inset" collapsible="icon" aria-hidden>
        <SidebarHeader>
          <IdentityShape shape="square" />
        </SidebarHeader>
        <SidebarContent className="gap-2 px-2">
          {PAGES.map((p) => (
            <Skeleton key={p.path} className="h-8 w-full" />
          ))}
        </SidebarContent>
        <SidebarFooter>
          <IdentityShape shape="round" />
        </SidebarFooter>
      </Sidebar>
      <SidebarInset className={SHELL_INSET}>
        <div aria-hidden className={SHELL_TOPBAR}>
          <Skeleton className="h-4 w-40 min-w-0" />
        </div>
        {bleeds(page) ? (
          <div className="flex min-h-0 flex-1 flex-col">{loading}</div>
        ) : (
          <div className={PAGE_COLUMN}>{loading}</div>
        )}
      </SidebarInset>
      <div aria-hidden data-slot="shell-skeleton-tabs" className={TAB_BAR_FRAME}>
        <div className={TAB_BAR_ROW}>
          {TABS.map((tab) => (
            <div key={tab.path} className={tabClass} data-current={tab.path === path || undefined}>
              {tab.path === path ? <TabMark /> : null}
              <tab.icon aria-hidden />
              {tab.label}
            </div>
          ))}
          <div className={tabClass} data-current={inMore || undefined}>
            {inMore ? <TabMark /> : null}
            <MoreIcon aria-hidden />
            {MORE_LABEL}
          </div>
        </div>
      </div>
    </SidebarProvider>
  );
}
