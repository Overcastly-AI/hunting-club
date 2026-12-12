import { type NeedsYouAction, type NeedsYouItem, type NeedsYouKind } from '@huntclub/shared';
import { Button } from '@huntclub/ui/components/button';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@huntclub/ui/components/empty';
import { cn } from '@huntclub/ui/lib/utils';
import {
  CircleCheck,
  Clock,
  CreditCard,
  Package,
  PenLine,
  UserPlus,
  type LucideIcon,
} from 'lucide-react';
import { type Ref } from 'react';
import { panelSection } from '../map/classes';
import { MAP_SLOTS } from '../map/slots';
import { pageHref, PAGES, type PagePath } from '../shell/routes';
import { NEEDS_YOU_EMPTY } from './myClubCopy';
import { SectionHead } from './SectionHead';

/** Where each kind of to-do is dealt with: a page of the admin, or on this map (null). */
const ACTION_PAGES: Record<NeedsYouAction, PagePath | null> = {
  billing: 'billing',
  roster: 'roster',
  mapPacks: 'maps',
  drawPropertyLine: null,
};

/** A to-do's tile (redesign spec 6.4): its tone's tint and icon, or quiet. */
const NEEDS_YOU_TILE: Record<NeedsYouKind, { icon: LucideIcon; tone: string }> = {
  paymentProblem: { icon: CreditCard, tone: 'bg-destructive-tint text-destructive' },
  subscriptionEnded: { icon: CreditCard, tone: 'bg-destructive-tint text-destructive' },
  subscriptionPaused: { icon: CreditCard, tone: 'bg-warning-tint text-warning' },
  noSubscription: { icon: CreditCard, tone: 'bg-secondary text-muted-foreground' },
  trialEnding: { icon: CreditCard, tone: 'bg-warning-tint text-warning' },
  subscriptionEnding: { icon: CreditCard, tone: 'bg-warning-tint text-warning' },
  noPropertyLine: { icon: PenLine, tone: 'bg-secondary text-muted-foreground' },
  noMapPack: { icon: Package, tone: 'bg-secondary text-muted-foreground' },
  mapPackFailed: { icon: Package, tone: 'bg-destructive-tint text-destructive' },
  guestPassEnding: { icon: Clock, tone: 'bg-warning-tint text-warning' },
  invitesNotUsed: { icon: UserPlus, tone: 'bg-secondary text-muted-foreground' },
};

/** Nothing needs the admin. */
function NeedsYouEmpty() {
  return (
    <Empty className="p-4">
      <EmptyHeader>
        <EmptyMedia>
          <CircleCheck aria-hidden />
        </EmptyMedia>
        <EmptyTitle role="heading" aria-level={3}>
          {NEEDS_YOU_EMPTY.title}
        </EmptyTitle>
        <EmptyDescription>{NEEDS_YOU_EMPTY.line}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

/** How the admin and NeedsYou's rows deal with a to-do drawn on this map: Draw. */
interface DrawTodo {
  onDraw?: (() => void) | undefined;
  drawing?: boolean | undefined;
}

/** Where a to-do is dealt with: its page of the admin, Draw on this map, or in the app. */
function NeedsYouAct(props: DrawTodo & { item: NeedsYouItem; titleId: string }) {
  const { item, titleId } = props;
  const page = ACTION_PAGES[item.action];
  const label = page ? PAGES.find((p) => p.path === page)!.label : null;
  if (page && label)
    return (
      <Button asChild variant="outline" size="sm">
        <a href={pageHref(page)} aria-describedby={titleId}>
          {label}
        </a>
      </Button>
    );
  if (item.action === 'drawPropertyLine' && props.onDraw)
    return (
      <Button
        variant="outline"
        size="sm"
        onClick={props.onDraw}
        disabled={props.drawing}
        aria-describedby={titleId}
      >
        {props.drawing ? 'Drawing' : 'Draw'}
      </Button>
    );
  return <span className="text-small whitespace-nowrap text-muted-foreground">In the app</span>;
}

/** One to-do: its tile, title and detail, and the way to deal with it. */
function NeedsYouRow(props: DrawTodo & { item: NeedsYouItem }) {
  const { item } = props;
  const titleId = `needs-${item.id}`;
  const tile = NEEDS_YOU_TILE[item.kind];
  return (
    <li className="flex items-center gap-3 py-2.5">
      <span
        aria-hidden
        className={cn(
          'grid size-7 shrink-0 place-items-center rounded-md [&_svg]:size-4',
          tile.tone,
        )}
      >
        <tile.icon />
      </span>
      <div data-slot={MAP_SLOTS.needsYouText} className="min-w-0 flex-1">
        <p id={titleId} className="m-0 text-body font-medium">
          {item.title}
        </p>
        {item.detail ? <p className="m-0 text-small text-muted-foreground">{item.detail}</p> : null}
      </div>
      <NeedsYouAct {...props} titleId={titleId} />
    </li>
  );
}

/** The admin's to-dos (the shared needsYou rules), each with the way to deal with it. */
export function NeedsYou(
  props: DrawTodo & {
    items: readonly NeedsYouItem[];
    /** The heading, focused when the peek's Badge opens the list. */
    headingRef?: Ref<HTMLHeadingElement>;
  },
) {
  return (
    <section className={cn(panelSection, 'grid gap-1')} aria-labelledby="needs-you">
      <SectionHead
        id="needs-you"
        title="Needs you"
        count={props.items.length}
        headingRef={props.headingRef}
      />
      {props.items.length === 0 ? (
        <NeedsYouEmpty />
      ) : (
        <ul className="m-0 grid list-none divide-y divide-border p-0">
          {props.items.map((item) => (
            <NeedsYouRow key={item.id} item={item} onDraw={props.onDraw} drawing={props.drawing} />
          ))}
        </ul>
      )}
    </section>
  );
}
