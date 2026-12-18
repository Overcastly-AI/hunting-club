// The site's page parts, on the UI kit (packages/ui) and its generated tokens: the content
// column, the bands that divide a page with hairlines, the page head, numbered steps, hairline
// rows, ticks, questions that open in place, and the product captures. Redesign spec 6.7.
import { Button } from '@huntclub/ui/components/button';
import { cn } from '@huntclub/ui/lib/utils';
import {
  focusRing,
  tapBox,
  tapFocusRing,
  textLink,
  touchHit,
} from '@huntclub/ui/lib/styles';
import { Check, ChevronDown } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { type Shot, SHOTS } from './images';
import { CTAS, type CtaKind, type SiteLink } from './links';

/** The content column: at most 1152 wide, 24 px gutters (16 on a phone). */
export function Wrap({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('mx-auto w-full max-w-page px-4 sm:px-6', className)} {...props} />;
}

/**
 * A section on a desktop laid out like a page of a field guide: its heading in the margin column
 * (4 of 12, held in view while its content scrolls), the content beside it (8 of 12). Below the
 * desktop width the two stack as before.
 */
export const MARGIN = {
  grid: 'lg:grid lg:grid-cols-12 lg:items-start lg:gap-x-12',
  head: 'lg:sticky lg:top-24 lg:col-span-4',
  body: 'lg:col-span-8',
} as const;

/** A band of the page: 72 above and below (64 on a phone), a hairline under it, no fill. */
export function Band({
  className,
  wrapClassName,
  children,
  ...props
}: ComponentProps<'section'> & { wrapClassName?: string }) {
  return (
    <section className={cn('border-b border-border py-16 sm:py-18', className)} {...props}>
      <Wrap className={wrapClassName}>{children}</Wrap>
    </section>
  );
}

/** A section's heading (h2) with its one muted line. */
export function SectionHead(props: {
  title: ReactNode;
  lede?: ReactNode;
  className?: string;
  /** The heading's id, when something is named by it (a table, a section). */
  id?: string;
}) {
  return (
    <div className={cn('grid max-w-section gap-2', props.className)}>
      <h2 id={props.id} className="text-headline text-balance">
        {props.title}
      </h2>
      {props.lede ? <p className="text-muted-foreground">{props.lede}</p> : null}
    </div>
  );
}

/** Calls to action: side by side, stacked full width on a phone. */
export function Actions(props: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col gap-3 sm:flex-row sm:flex-wrap', props.className)}>
      {props.children}
    </div>
  );
}

/** A link drawn as a kit Button (the one orange `default` at most once per view). */
export function LinkButton({
  link,
  ...props
}: Omit<ComponentProps<typeof Button>, 'asChild' | 'children'> & { link: SiteLink }) {
  return (
    <Button asChild size="lg" {...props}>
      <a href={link.href}>{link.label}</a>
    </Button>
  );
}

/**
 * A call to action (links.ts CTAS): "Join the iPhone beta" or "Get club early access", the same
 * words and destination wherever it is. The variant says how loud it is on that page.
 */
export function Cta({
  to,
  ...props
}: Omit<ComponentProps<typeof LinkButton>, 'link'> & { to: CtaKind }) {
  return <LinkButton link={CTAS[to]} {...props} />;
}

/** A page's head: the h1, its lede and the page's actions, in a band of its own. */
export function PageHead(props: {
  title: ReactNode;
  lede?: ReactNode;
  children?: ReactNode;
  /** Long documents (Privacy, Terms) take the section size, not the display size. */
  size?: 'display' | 'headline';
}) {
  return (
    <Band>
      <div className="grid max-w-head gap-4">
        <h1
          className={cn(
            props.size === 'headline' ? 'text-headline' : 'text-display',
            'text-balance',
          )}
        >
          {props.title}
        </h1>
        {props.lede ? (
          <p className="max-w-measure text-lede text-muted-foreground">{props.lede}</p>
        ) : null}
        {props.children ? <Actions className="mt-2">{props.children}</Actions> : null}
      </div>
    </Band>
  );
}

/** A link inside a sentence: foreground, underlined in muted. */
export function TextLink({ className, ...props }: ComponentProps<'a'>) {
  return <a className={cn('font-medium', textLink, focusRing, className)} {...props} />;
}

/**
 * A link on its own line (not in a sentence): the text link look on its words, inside a box that is
 * itself the 48 x 48 tap (`tapBox`, UI review 2026-12-18). The box's 8 above and below the old 32
 * tall row are taken back in negative margin, so nothing around it moves.
 */
export function StandaloneLink({ className, children, ...props }: ComponentProps<'a'>) {
  return (
    <a className={cn(tapBox, '-my-2 justify-start', className)} {...props}>
      <span className={cn(textLink, 'rounded-xs', tapFocusRing)}>{children}</span>
    </a>
  );
}

/** A real sequence, so numbered: three columns of numeral, title and a muted line. */
export function Steps(props: { steps: readonly { title: string; text: string }[] }) {
  return (
    <ol className="mt-8 grid gap-8 sm:grid-cols-3 sm:gap-6">
      {props.steps.map((step, i) => (
        <li key={step.title}>
          <span aria-hidden="true" className="text-headline text-muted-foreground tabular-nums">
            {i + 1}
          </span>
          <h3 className="mt-3 text-title">{step.title}</h3>
          <p className="mt-1 text-muted-foreground">{step.text}</p>
        </li>
      ))}
    </ol>
  );
}

/** One thing per line, divided by hairlines: a title and an optional muted line. */
export function Rows(props: {
  rows: readonly { title: string; text?: string }[];
  columns?: boolean;
  /** Sentences, not titles: body text, no heading. */
  plain?: boolean;
  className?: string;
}) {
  return (
    <ul
      className={cn(
        'grid border-t border-border',
        props.columns && 'lg:grid-cols-2 lg:gap-x-12',
        props.className,
      )}
    >
      {props.rows.map((row) => (
        <li key={row.title} className="border-b border-border py-4">
          {props.plain ? <p>{row.title}</p> : <h3 className="text-title">{row.title}</h3>}
          {row.text ? <p className="mt-1 text-muted-foreground">{row.text}</p> : null}
        </li>
      ))}
    </ul>
  );
}

/** What a plan includes: a muted tick and the words. */
export function Ticks(props: { items: readonly string[]; className?: string }) {
  return (
    <ul className={cn('grid gap-2', props.className)}>
      {props.items.map((item) => (
        <li key={item} className="flex gap-2.5">
          <Check aria-hidden="true" className="mt-1 size-4 shrink-0 text-muted-foreground" />
          {item}
        </li>
      ))}
    </ul>
  );
}

/** Questions that open in place: 56 tall rows, a chevron, a hairline under each. */
/** A question and its plain answer; `link` follows the answer (a page with the full terms). */
export interface QuestionItem {
  readonly q: string;
  readonly a: string;
  readonly link?: { readonly label: string; readonly href: string };
}

export function Questions(props: { items: readonly QuestionItem[]; className?: string }) {
  return (
    <div className={cn('border-t border-border', props.className)}>
      {props.items.map((item) => (
        <details key={item.q} className="group border-b border-border">
          <summary
            className={cn(
              'flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 py-3 font-medium [&::-webkit-details-marker]:hidden',
              touchHit,
              focusRing,
            )}
          >
            {item.q}
            <ChevronDown
              aria-hidden="true"
              className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
            />
          </summary>
          <p className="max-w-prose pb-4 text-muted-foreground">
            {item.a}
            {item.link ? (
              <>
                {' '}
                <TextLink href={item.link.href}>{item.link.label}</TextLink>
              </>
            ) : null}
          </p>
        </details>
      ))}
    </div>
  );
}

/**
 * A capture in the device's theme: the dark one, or the daylight one when the device prefers
 * light. Below the fold it loads lazily; the hero's loads first.
 */
export function Picture(props: { shot: Shot; className?: string; priority?: boolean }) {
  const { shot } = props;
  // `contents`: the <img> sizes against the frame around it, as if the <picture> were not there.
  return (
    <picture className="contents">
      <source srcSet={shot.daylight} media="(prefers-color-scheme: light)" />
      <img
        src={shot.dark}
        width={shot.width}
        height={shot.height}
        alt={shot.alt}
        loading={props.priority ? 'eager' : 'lazy'}
        decoding="async"
        fetchPriority={props.priority ? 'high' : undefined}
        className={cn('block', props.className)}
      />
    </picture>
  );
}

/** The frame a capture sits in on a page: a hairline, radius xl, no shadow. */
export const SHOT_FRAME = 'overflow-hidden rounded-xl border border-border bg-card';

/**
 * The clubhouse board in a wall tablet's bezel (/clubs leads with it; the home page's club
 * section shows it too). `priority` when it is the first picture on the page.
 */
export function WallTablet(props: { priority?: boolean; className?: string }) {
  return (
    <figure
      className={cn(
        'max-w-wide rounded-board border border-hud-border bg-card p-2.5 shadow-lg sm:rounded-[calc(var(--radius-board)+var(--spacing)*2)] sm:p-4',
        props.className,
      )}
    >
      <Picture
        shot={SHOTS.featureBoard}
        priority={props.priority}
        className="h-auto w-full rounded-[calc(var(--radius-board)-var(--spacing)*2)]"
      />
    </figure>
  );
}
