// The phone tab bar's pieces that the Shell and its placeholders (ShellSkeleton, and the first
// paint written into index.html from it) share, so the placeholder's tabs are the real ones'.
import { focusRing } from '@huntclub/ui/lib/styles';
import { cn } from '@huntclub/ui/lib/utils';
import { Ellipsis } from 'lucide-react';
import { TAB_PAGES, type PagePath } from './routes';

/** The phone tab bar's last slot, which opens the More sheet. */
export const MORE_LABEL = 'More';

/** Its icon. */
export const MoreIcon = Ellipsis;

/** The tab bar's tabs before More: each page's icon and the start of its name. */
export const TABS = TAB_PAGES.map((page) => ({
  path: page.path as PagePath,
  icon: page.icon,
  label: 'shortLabel' in page ? page.shortLabel : page.label,
}));

/** A tab: 20 icon over its 13/500 word, the current one in the foreground with a 24 x 2 mark on top. */
export const tabClass = cn(
  'relative flex h-full w-full flex-col items-center justify-center gap-0.5 border-0 bg-transparent px-0.5 text-tab-label whitespace-nowrap text-muted-foreground no-underline aria-[current=page]:text-foreground data-[current=true]:text-foreground [&_svg]:size-icon',
  focusRing,
);

/** The current tab's 24 x 2 mark along the bar's top edge. */
export function TabMark() {
  return (
    <span
      aria-hidden="true"
      className="absolute top-0 left-1/2 h-0.5 w-6 -translate-x-1/2 rounded-b-sm bg-foreground"
    />
  );
}
