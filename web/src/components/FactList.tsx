import { cn } from '@huntclub/ui/lib/utils';
import type { ReactNode } from 'react';

export interface Fact {
  label: string;
  value: ReactNode;
  /** A 13 muted line under the value (a grace period, a discount). */
  hint?: ReactNode;
  /**
   * The hint's line is held whether or not there is one, so the list stands the same height in
   * every state (Billing's status line: the free trial, the grace period, or nothing).
   */
  keepHintLine?: boolean;
}

/** A placeholder fact: its label and value as shapes, and its hint's line when it keeps one. */
export type FactShape = Omit<Fact, 'label'> & { label: ReactNode };

/**
 * Facts read as label and value (a plan's status and renewal, a map pack's estimate): a list
 * named for screen readers, each fact its 13 muted label over the value, in a row that wraps.
 */
export function FactList(props: { label: string; facts: readonly Fact[]; className?: string }) {
  return (
    <FactFrame aria-label={props.label} className={props.className}>
      {props.facts.map((fact) => (
        <FactItem key={fact.label} {...fact} />
      ))}
    </FactFrame>
  );
}

/**
 * A FactList's place while its facts load: the same list and rows, each label and value a
 * placeholder (`facts`, in the shapes' own text styles), so the rows stand as the facts will.
 */
export function FactListShape(props: { facts: readonly FactShape[]; className?: string }) {
  return (
    <FactFrame aria-hidden className={props.className}>
      {props.facts.map((fact, i) => (
        <FactItem key={i} {...fact} />
      ))}
    </FactFrame>
  );
}

function FactFrame(props: {
  'aria-label'?: string;
  'aria-hidden'?: boolean;
  className?: string | undefined;
  children: ReactNode;
}) {
  const { className, ...rest } = props;
  return (
    <ul
      data-slot="fact-list"
      className={cn('m-0 flex list-none flex-wrap gap-x-8 gap-y-3 p-0', className)}
      {...rest}
    />
  );
}

function FactItem(fact: FactShape) {
  return (
    <li className="grid min-w-0 content-start gap-0.5">
      <span className="text-small text-muted-foreground">{fact.label}</span>
      {/* At least a line tall, a Badge centred in it: the row's height never hangs on the
          font's metrics (one px moved when Archivo replaced the fallback, UI review 2026-12-09). */}
      <span className="flex min-h-lh min-w-0 items-center text-body font-medium tabular-nums">
        {fact.value}
      </span>
      {fact.hint || fact.keepHintLine ? (
        <span
          data-slot="fact-hint"
          className={cn(
            'max-w-[40ch] text-small text-muted-foreground',
            fact.keepHintLine && 'min-h-lh',
          )}
        >
          {fact.hint}
        </span>
      ) : null}
    </li>
  );
}
