import { avatarVariants } from '@huntclub/ui/components/avatar';
import { Skeleton } from '@huntclub/ui/components/skeleton';
import {
  SidebarMenu,
  SidebarMenuItem,
  sidebarMenuButtonVariants,
} from '@huntclub/ui/components/sidebar';
import { cn } from '@huntclub/ui/lib/utils';
import { LineShape } from '../components/shapes';

/**
 * The sidebar's club switcher or account row before /me answers: the row's own frame (the
 * menu button's `lg` size, 48 tall), the avatar's place (square for the club, round for the
 * person) and its two lines at their own text styles and line heights (14/600 name, 13 second
 * line), so the club or the account lands with nothing moving (UI Director, 2026-12-12).
 */
export function IdentityShape(props: { shape: 'round' | 'square' }) {
  return (
    <SidebarMenu aria-hidden data-shape="identity">
      <SidebarMenuItem>
        <div className={cn(sidebarMenuButtonVariants({ size: 'lg' }), 'pointer-events-none')}>
          <Skeleton className={avatarVariants({ shape: props.shape })} />
          <span className="grid min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
            <span className="text-label font-semibold">
              <LineShape className="w-32" />
            </span>
            <span className="text-small">
              <LineShape className="w-20" />
            </span>
          </span>
        </div>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
