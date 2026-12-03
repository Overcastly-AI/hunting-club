import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@huntclub/ui/components/empty';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

/**
 * What an empty list or page says instead of "No X yet." (redesign spec 5, Empty): the 48 icon in
 * `--muted-foreground`, a 16/600 title as a heading, one line and at most one action. An empty
 * screen is an invitation to act.
 */
export function EmptyState(props: {
  icon: LucideIcon;
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  /** The title's heading level in the page outline (default h2). */
  titleAs?: 'h2' | 'h3';
  className?: string;
}) {
  const Icon = props.icon;
  return (
    <Empty className={props.className}>
      <EmptyHeader>
        <EmptyMedia>
          <Icon aria-hidden />
        </EmptyMedia>
        <EmptyTitle role="heading" aria-level={props.titleAs === 'h3' ? 3 : 2}>
          {props.title}
        </EmptyTitle>
        {props.children ? <EmptyDescription>{props.children}</EmptyDescription> : null}
      </EmptyHeader>
      {props.action ? <EmptyContent>{props.action}</EmptyContent> : null}
    </Empty>
  );
}
