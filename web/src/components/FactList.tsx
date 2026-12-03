import { cn } from '@huntclub/ui/lib/utils';
import type { ReactNode } from 'react';

export interface Fact {
  label: string;
  value: ReactNode;
  /** A 13 muted line under the value (a grace period, a discount). */
  hint?: ReactNode;
}

/**
 * Facts read as label and value (a plan's status and renewal, a map pack's estimate): a list
 * named for screen readers, each fact its 13 muted label over the value, in a row that wraps.
 */
export function FactList(props: { label: string; facts: readonly Fact[]; className?: string }) {
  return (
    <ul
      aria-label={props.label}
      data-slot="fact-list"
      className={cn('m-0 flex list-none flex-wrap gap-x-8 gap-y-3 p-0', props.className)}
    >
      {props.facts.map((fact) => (
        <li key={fact.label} className="grid min-w-0 content-start gap-0.5">
          <span className="text-small text-muted-foreground">{fact.label}</span>
          <span className="text-body font-medium tabular-nums">{fact.value}</span>
          {fact.hint ? (
            <span data-slot="fact-hint" className="max-w-[40ch] text-small text-muted-foreground">
              {fact.hint}
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
