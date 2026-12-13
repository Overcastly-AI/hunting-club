import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@huntclub/ui/components/empty';
import { cn } from '@huntclub/ui/lib/utils';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { filledShape, WordsShape } from './shapes';

/**
 * Where an empty state sits:
 * - `page`: it is the page's content, so it starts right under the header (or the page's
 *   toolbar), left aligned like the header over it, its lines no wider than the header's line
 *   (60ch), rather than centred in the column's width.
 * - `inset`: inside a Card or a table, centred in its box.
 */
export type EmptyPlacement = 'page' | 'inset';

const PLACEMENT: Record<EmptyPlacement, { root: string; column: string }> = {
  page: {
    root: 'max-w-measure flex-none items-start justify-start p-0 pt-2 text-left',
    column: 'max-w-none items-start',
  },
  inset: { root: '', column: '' },
};

interface EmptyStateProps {
  icon: LucideIcon;
  title: ReactNode;
  children?: ReactNode;
  /** What to do next, in order. */
  steps?: readonly ReactNode[];
  action?: ReactNode;
  /** The title's heading level in the page outline (default h2). */
  titleAs?: 'h2' | 'h3';
  /** Default `inset`. */
  placement?: EmptyPlacement;
  className?: string;
  /**
   * Its placeholder while the page loads (an empty state that never depends on the data, such
   * as Billing's invoices): the icon and words drawn as bars at their own size (shapes.tsx).
   */
  shape?: boolean;
}

/**
 * What an empty list or page says instead of "No X yet." (redesign spec 5, Empty): the 48 icon in
 * `--muted-foreground`, a 16/600 title as a heading, one line, the next steps where they help (in
 * order, so a numbered list) and at most one action. An empty screen is an invitation to act.
 * The one empty state of every page, Card and table (`placement`).
 */
export function EmptyState(props: EmptyStateProps) {
  const Icon = props.icon;
  const placement = props.placement ?? 'inset';
  const place = PLACEMENT[placement];
  const words = (node: ReactNode) => (props.shape ? <WordsShape>{node}</WordsShape> : node);
  return (
    <Empty
      data-placement={placement}
      data-shape={props.shape ? 'empty' : undefined}
      aria-hidden={props.shape || undefined}
      className={cn(place.root, props.className)}
    >
      <EmptyHeader className={place.column}>
        <EmptyMedia>
          <Icon aria-hidden className={props.shape ? filledShape : undefined} />
        </EmptyMedia>
        <EmptyTitle
          {...(props.shape
            ? {}
            : { role: 'heading', 'aria-level': props.titleAs === 'h3' ? 3 : 2 })}
        >
          {words(props.title)}
        </EmptyTitle>
        {props.children ? <EmptyDescription>{words(props.children)}</EmptyDescription> : null}
      </EmptyHeader>
      {props.steps?.length ? (
        <ol
          data-slot="empty-steps"
          className="m-0 grid list-decimal gap-1 pl-6 text-left text-body text-muted-foreground marker:tabular-nums"
        >
          {props.steps.map((step, i) => (
            <li key={i}>{step}</li>
          ))}
        </ol>
      ) : null}
      {props.action ? <EmptyContent className={place.column}>{props.action}</EmptyContent> : null}
    </Empty>
  );
}
