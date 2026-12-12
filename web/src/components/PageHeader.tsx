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
  /** The description's place in lines, held whatever its words (DescriptionLines). */
  descriptionLines?: DescriptionLines;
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
        props.description ? (
          <p className={cn(descriptionText, HELD_LINES[props.descriptionLines ?? 1], 'm-0')}>
            {props.description}
          </p>
        ) : null
      }
      actions={props.actions}
    />
  );
}

const titleText = 'text-page-title text-foreground';
const descriptionText = 'max-w-measure text-body text-muted-foreground';

/**
 * How many lines a page's description holds: one, or two for a summary that loads and may wrap
 * (Stands and zones' counts and acreage), so the header is one height while it loads and after.
 */
export type DescriptionLines = 1 | 2;
const HELD_LINES: Record<DescriptionLines, string | undefined> = {
  1: undefined,
  2: 'min-h-[2lh]',
};

/** A description's words before they load: a bar to each of its lines, the last one shorter. */
export function DescriptionShape(props: { lines?: DescriptionLines }) {
  const lines = props.lines ?? 1;
  return Array.from({ length: lines }, (_, i) => (
    <LineShape key={i} className={i && i === lines - 1 ? 'w-2/3' : 'w-full max-w-form'} />
  ));
}

/**
 * A page header's place while its page loads: the same frame, its title and its description's
 * lines as bars at their own line heights, and its actions' places when it has any (drawn as the
 * page draws them), so the content under it starts where the page's will.
 */
export function PageHeaderShape(props: {
  descriptionLines?: DescriptionLines;
  actions?: ReactNode;
  /** Wraps the actions' row (a first-paint part its stylesheet may hide, placesCards.tsx). */
  actionsPart?: (row: ReactNode) => ReactNode;
}) {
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
          <DescriptionShape lines={props.descriptionLines} />
        </div>
      }
      actions={props.actions}
      actionsPart={props.actionsPart}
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
  actionsPart?: (row: ReactNode) => ReactNode;
}) {
  const part = props.actionsPart ?? ((row: ReactNode) => row);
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
        {props.actions
          ? part(
              <div className="flex flex-wrap items-center gap-2 docked:justify-end">
                {props.actions}
              </div>,
            )
          : null}
      </div>
      <Separator className="mt-6" />
    </header>
  );
}
