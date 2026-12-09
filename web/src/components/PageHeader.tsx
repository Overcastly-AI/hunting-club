import { Button } from '@huntclub/ui/components/button';
import { Separator } from '@huntclub/ui/components/separator';
import { focusRing } from '@huntclub/ui/lib/styles';
import { cn } from '@huntclub/ui/lib/utils';
import { ArrowLeft } from 'lucide-react';
import type { ReactNode, Ref } from 'react';
import { LineShape } from './shapes';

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
    <HeaderFrame
      back={
        props.back ? (
          <Button asChild variant="link" size="sm" className="justify-self-start">
            <a href={props.back.href}>
              <ArrowLeft aria-hidden />
              {props.back.label}
            </a>
          </Button>
        ) : null
      }
      title={
        <>
          <h1
            id={props.titleId}
            className={cn(titleText, 'm-0 rounded-sm', focusRing)}
            tabIndex={-1}
            ref={props.titleRef}
          >
            {props.title}
          </h1>
          {props.status}
        </>
      }
      description={
        props.description ? <p className={cn(descriptionText, 'm-0')}>{props.description}</p> : null
      }
      actions={
        props.actions ? (
          <div className="flex flex-wrap items-center gap-2 docked:justify-end">
            {props.actions}
          </div>
        ) : null
      }
    />
  );
}

const titleText = 'text-page-title text-foreground';
const descriptionText = 'max-w-[60ch] text-body text-muted-foreground';

/**
 * A page header's place while its page loads: the same frame, its title and its one line as
 * bars at their own line heights, so the content under it starts where the page's will.
 */
export function PageHeaderShape() {
  return (
    <HeaderFrame
      shape
      title={
        <div className={cn(titleText, 'min-w-0 flex-1')}>
          <LineShape className="w-48" />
        </div>
      }
      description={
        <div className={descriptionText}>
          <LineShape className="w-full max-w-md" />
        </div>
      }
    />
  );
}

/** PageHeader's frame, which its placeholder shares (one measure for both). */
function HeaderFrame(props: {
  shape?: boolean;
  back?: ReactNode;
  title: ReactNode;
  description: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header
      data-slot={props.shape ? undefined : 'page-header'}
      data-shape={props.shape ? 'heading' : undefined}
      aria-hidden={props.shape || undefined}
      className="mb-4 pt-6"
    >
      <div className="grid gap-4 docked:grid-cols-[minmax(0,1fr)_auto] docked:items-end">
        <div className="grid min-w-0 gap-1">
          {props.back}
          <div className="flex flex-wrap items-center gap-3">{props.title}</div>
          {props.description}
        </div>
        {props.actions}
      </div>
      <Separator className="mt-6" />
    </header>
  );
}
