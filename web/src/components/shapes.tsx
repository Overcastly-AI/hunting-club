import { Skeleton, skeletonFill } from '@huntclub/ui/components/skeleton';
import { cn } from '@huntclub/ui/lib/utils';
import type { ReactNode } from 'react';

// Placeholder pieces that keep the real thing's measure, so a page's placeholder and the page
// that replaces it are the same height (UI review 2026-12-09, round 3: Billing's cards moved
// 37 px when its title drew and 103 px when its data came). Each sits inside the same component
// and text style as the words it stands for and takes its size from them.

/**
 * One line of the surrounding text style: exactly its line height (`1lh`), with a bar the size of
 * its letters (`1em`) across `className`'s width. For words not known yet (a page's description).
 */
export function LineShape(props: { className?: string }) {
  return (
    <span data-shape="line" aria-hidden className="flex h-lh min-w-0 items-center">
      <Skeleton className={cn('h-[1em] max-w-full', props.className)} />
    </span>
  );
}

/**
 * Words drawn as bars: the words themselves, unseen, on the placeholder's fill, so they wrap
 * and stand exactly as the real ones will (a card's title, an empty state's line).
 */
export function WordsShape(props: { children: ReactNode }) {
  return (
    <span
      data-shape="words"
      aria-hidden
      className={cn(skeletonFill, 'rounded-sm box-decoration-clone text-transparent')}
    >
      {props.children}
    </span>
  );
}

/** The fill and unseen words on a component drawn in its real size (a Button, a Badge). */
export const filledShape = cn(
  skeletonFill,
  'pointer-events-none border-transparent text-transparent shadow-none',
);

/**
 * On a box a page and its placeholder both draw (Billing's cards, Stands and zones' cards), named
 * the same in each: it stands where it lands from the first paint to the data (shoot.ts compares
 * the tops at each stage, the tests the frames).
 */
export const STEADY_ATTRIBUTE = 'data-steady';

/** The STEADY_ATTRIBUTE prop for a box named `name`. */
export const steady = (name: string) => ({ [STEADY_ATTRIBUTE]: name });
