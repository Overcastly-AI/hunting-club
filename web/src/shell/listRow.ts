import { controlIcon, focusRing } from '@huntclub/ui/lib/styles';
import { cn } from '@huntclub/ui/lib/utils';

/**
 * A list row in a panel (redesign spec 3: 40 on desktop, 48 on touch, rows touching but never
 * overlapping): the phone's More sheet links, Privacy, Terms and Sign out. The current page is
 * on `--accent`, never orange.
 */
export const listRow = cn(
  'relative flex h-list-row w-full items-center gap-3 rounded-md border-0 bg-transparent px-2 text-left text-body text-foreground no-underline transition-colors hover:bg-accent aria-[current=page]:bg-accent [&_svg]:text-muted-foreground',
  focusRing,
  controlIcon,
);
