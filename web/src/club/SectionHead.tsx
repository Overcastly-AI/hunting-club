import { Badge } from '@huntclub/ui/components/badge';
import { focusRing } from '@huntclub/ui/lib/styles';
import { cn } from '@huntclub/ui/lib/utils';
import { type ReactNode, type Ref } from 'react';
import { sectionHead } from '../map/classes';

/**
 * A section's head (redesign spec 6.4: 13/500 muted, 32 tall): its title, a count Badge with the
 * title's words (so the heading reads "Needs you 3"), and an action at the right.
 */
export function SectionHead(props: {
  id: string;
  title: string;
  count?: number;
  action?: ReactNode;
  headingRef?: Ref<HTMLHeadingElement> | undefined;
}) {
  return (
    <div className={sectionHead}>
      <h2
        id={props.id}
        tabIndex={-1}
        ref={props.headingRef}
        className={cn(
          'm-0 flex min-w-0 flex-1 items-center justify-between gap-2 rounded-sm text-section-head',
          focusRing,
        )}
      >
        {props.title}
        {props.count === undefined ? null : (
          <>
            {' '}
            <Badge variant="secondary" size="count">
              {props.count}
            </Badge>
          </>
        )}
      </h2>
      {props.action}
    </div>
  );
}
