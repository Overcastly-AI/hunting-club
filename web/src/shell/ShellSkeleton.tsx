import { Skeleton } from '@huntclub/ui/components/skeleton';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarInset,
  SidebarProvider,
} from '@huntclub/ui/components/sidebar';
import { cn } from '@huntclub/ui/lib/utils';
import { Loading } from '../components/Loading';
import { PAGE_COLUMN, SHELL_INSET, SHELL_TOPBAR, TAB_BAR_FRAME, TAB_BAR_ROW } from './layout';
import { bleeds, currentPath, PAGES, TAB_PAGES } from './routes';

/**
 * The signed-in shell before its code or the session has loaded (a kept session restoring): the
 * sidebar and topbar beside the sidebar, the tab bar on a phone, and the page's own placeholder
 * in the inset, all in the Shell's frame. A cold load of My club then goes straight from this to
 * the club, never through a bare stub (UI review 2026-12-09). Its shapes wait the one run delay
 * (Loading); the frame is the page's own and shows at once.
 */
export function ShellSkeleton() {
  const path = currentPath();
  const page = PAGES.find((p) => p.path === path);
  const loading = <Loading layout={page?.skeleton} heading padded={false} />;
  return (
    <SidebarProvider data-slot="shell-skeleton">
      <Sidebar variant="inset" collapsible="icon" aria-hidden>
        <SidebarHeader>
          <Skeleton className="h-12 w-full" />
        </SidebarHeader>
        <SidebarContent className="gap-2 px-2">
          {PAGES.map((p) => (
            <Skeleton key={p.path} className="h-8 w-full" />
          ))}
        </SidebarContent>
        <SidebarFooter>
          <Skeleton className="h-12 w-full" />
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
      <div aria-hidden className={TAB_BAR_FRAME}>
        <div className={TAB_BAR_ROW}>
          {[...TAB_PAGES, null].map((p, i) => (
            <div
              key={p?.path ?? i}
              className="grid place-content-center justify-items-center gap-1"
            >
              <Skeleton className={cn('size-icon', p?.path === path && 'bg-input')} />
              <Skeleton className="h-2.5 w-10 max-w-full" />
            </div>
          ))}
        </div>
      </div>
    </SidebarProvider>
  );
}
