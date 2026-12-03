import { Button } from '@huntclub/ui/components/button';
import { Separator } from '@huntclub/ui/components/separator';
import { focusRing } from '@huntclub/ui/lib/styles';
import { cn } from '@huntclub/ui/lib/utils';
import { ArrowLeft } from 'lucide-react';
import type { ReactNode, Ref } from 'react';

/**
 * Every page's header (redesign spec 6.1): 24 above, an optional back link, the title (h1, 24/32;
 * 20/28 on touch) with an optional status, one muted line (60ch at most), and the actions
 * right-aligned and bottom-aligned in their own column (at most one primary); then a Separator,
 * 16 above the content. On a phone the actions drop under the words. The h1 takes focus on
 * route change (tabIndex -1); only :focus-visible draws a ring.
 */
export function PageHeader(props: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  status?: ReactNode;
  back?: { href: string; label: string };
  /** The h1's id, for a section named by it (aria-labelledby). */
  titleId?: string;
  titleRef?: Ref<HTMLHeadingElement>;
}) {
  return (
    <header data-slot="page-header" className="mb-4 pt-6">
      <div className="grid gap-4 docked:grid-cols-[minmax(0,1fr)_auto] docked:items-end">
        <div className="grid min-w-0 gap-1">
          {props.back ? (
            <Button asChild variant="link" size="sm" className="justify-self-start">
              <a href={props.back.href}>
                <ArrowLeft aria-hidden />
                {props.back.label}
              </a>
            </Button>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            <h1
              id={props.titleId}
              className={cn('m-0 rounded-sm text-page-title text-foreground', focusRing)}
              tabIndex={-1}
              ref={props.titleRef}
            >
              {props.title}
            </h1>
            {props.status}
          </div>
          {props.description ? (
            <p className="m-0 max-w-[60ch] text-body text-muted-foreground">{props.description}</p>
          ) : null}
        </div>
        {props.actions ? (
          <div className="flex flex-wrap items-center gap-2 docked:justify-end">
            {props.actions}
          </div>
        ) : null}
      </div>
      <Separator className="mt-6" />
    </header>
  );
}
