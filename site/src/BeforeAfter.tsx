// Before and after (clubsCopy BEFORE_AFTER): the paper sheet at the gate, then the board. /clubs and
// /about draw it.
import { cn } from '@huntclub/ui/lib/utils';
import { BEFORE_AFTER } from './pages/clubsCopy';

/** The two side by side on a desktop between hairlines, "Before" muted; stacked on a phone. */
export function BeforeAfterList(props: { className?: string }) {
  return (
    <dl className={cn('grid border-t border-border lg:grid-cols-2', props.className)}>
      {BEFORE_AFTER.map((item, i) => (
        <div
          key={item.label}
          className={cn(
            'grid gap-2 py-6',
            i === 0 ? 'border-b border-border lg:border-r lg:border-b-0 lg:pr-12' : 'lg:pl-12',
          )}
        >
          <dt className={cn('text-title', i === 0 && 'text-muted-foreground')}>{item.label}</dt>
          <dd className={cn('text-lede', i === 0 && 'text-muted-foreground')}>{item.text}</dd>
        </div>
      ))}
    </dl>
  );
}
