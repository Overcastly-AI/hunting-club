// Stands and zones' header, cards and table columns, which the page and its placeholder share
// (UI review 2026-12-09, round 4: the placeholder's bare tables stood 24 px above the page's cards
// beside the sidebar and 88 px on a phone, and its header lost its line while the data loaded).
// The page (StandsAndZones.tsx) fills them with the club's stands and zones; PlacesListShape fills
// the same frames with placeholders of the same rows, and Loading draws it in the page, in the
// shell's skeleton and in index.html's first paint. Small and free of the page's own code (and of
// the table's: DataTableShape draws its rows): Loading is in the app's first chunk.
import { Button } from '@huntclub/ui/components/button';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@huntclub/ui/components/card';
import {
  type DataTableColumnMeta,
  DataTableShape,
  type DataTableShapeColumn,
} from '@huntclub/ui/components/data-table-frame';
import { fieldClasses } from '@huntclub/ui/components/input';
import { Skeleton } from '@huntclub/ui/components/skeleton';
import { cn } from '@huntclub/ui/lib/utils';
import { Pentagon, Plus, TreePine } from 'lucide-react';
import { Fragment, useContext, useState, type ReactNode } from 'react';
import { EmptyState } from '../components/EmptyState';
import { InFirstPaint } from '../components/firstPaint';
import { PageHeaderShape, type DescriptionLines } from '../components/PageHeader';
import { filledShape, LineShape, steady, WordsShape } from '../components/shapes';
import { StandStatus } from '../components/StandStatus';
import {
  PLACES_FIRST_PAINT_ROWS,
  PLACES_FIRST_VISIT,
  PLACES_PART_ATTRIBUTE,
  placesPartShown,
  rememberedPlacesShape,
  type PlacesShapePart,
  type PlacesShapeState,
} from '../placesShape';

/**
 * The summary under the title ("3 stands and 2 zones on 640 acres. Every member's map has
 * them.") wraps to two lines beside an admin's Add stand and on a phone: its place is held at two.
 */
export const PLACES_DESCRIPTION_LINES: DescriptionLines = 2;

/** The admin's actions: Add stand in the header, Draw zone on the Zones card. */
export const ADD_STAND = 'Add stand';
export const AddStandIcon = Plus;
export const DRAW_ZONE = 'Draw zone';
export const DrawZoneIcon = Pentagon;

/** The Stands card's filter: its name, its width and its height (a 48 floor on touch). */
export const FILTER_STANDS = 'Filter stands';
export const FILTER_WIDTH = 'w-[220px]';
export const FILTER_HEIGHT = 'h-control-sm';

/** Each table's empty state, the page's and its placeholder's. */
export const NO_STANDS = {
  icon: TreePine,
  title: 'No stands yet',
  line: 'Add the stands members check in at. Stands are optional.',
};
export const NO_ZONES = {
  icon: DrawZoneIcon,
  title: 'No zones yet',
  line: 'Draw zones to split the property into named parts, like North 40 or Creek Bottom.',
};

/** A Card title's count: muted, tabular. */
export const Count = ({ n }: { n: number }) => (
  <span className="text-muted-foreground tabular-nums">{n}</span>
);

/** The 28 type tile: `--secondary` with the 16 icon (a stand's type, a zone's own outline). */
export const Tile = ({ children }: { children: ReactNode }) => (
  <span className="grid size-7 shrink-0 place-items-center rounded-md bg-secondary text-secondary-foreground [&_svg:not([class*='size-'])]:size-4">
    {children}
  </span>
);

/** The Stands or Zones Card: its name (with its count) and action over its table. */
export function PlacesCard(props: {
  name: 'stands' | 'zones';
  shape?: boolean;
  title: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card
      {...steady(props.name)}
      data-shape={props.shape ? 'card' : undefined}
      aria-hidden={props.shape || undefined}
    >
      <CardHeader className="items-center">
        {props.shape ? (
          <CardTitle>{props.title}</CardTitle>
        ) : (
          <CardTitle role="heading" aria-level={2}>
            {props.title}
          </CardTitle>
        )}
        {props.action ? <CardAction className="self-center">{props.action}</CardAction> : null}
      </CardHeader>
      <CardContent className="px-0">{props.children}</CardContent>
    </Card>
  );
}

/** The cards' column: Stands over Zones. */
export const PLACES_CARDS = 'grid grid-cols-[minmax(0,1fr)] gap-4';

/** A column's header and metadata, which the page's columns and their placeholders share. */
interface ColumnFrame {
  header?: string;
  meta?: DataTableColumnMeta;
}

/** The actions column: as narrow as its menu, held at the right edge, at the top row's end. */
const ACTIONS: ColumnFrame = { meta: { stack: 'end', fit: true, pin: true } };

/** The Stands table's columns, in order. */
export const STAND_COLUMN_FRAMES = {
  name: { header: 'Name', meta: { stack: 'title' } },
  type: { header: 'Type' },
  zone: { header: 'Zone' },
  // Stacked: after the type and zone, so the top row keeps the name and its menu.
  status: { header: 'Status', meta: { stack: 'badge' } },
  actions: ACTIONS,
} as const satisfies Record<string, ColumnFrame>;

/** The Zones table's columns, in order. */
export const ZONE_COLUMN_FRAMES = {
  name: { header: 'Name', meta: { stack: 'title' } },
  standCount: { header: 'Stands', meta: { numeric: true } },
  acres: { header: 'Size', meta: { numeric: true } },
  actions: ACTIONS,
} as const satisfies Record<string, ColumnFrame>;

/** A row's name before it loads: its tile and a bar, as PlaceName lays them out. */
const NAME_SHAPE = (
  <span className="flex min-w-0 items-center gap-2.5 text-body">
    <Skeleton className="size-7 shrink-0" />
    <LineShape className="w-32" />
  </span>
);

/** The row's menu before it loads: the ghost button's own box with a bar for its icon. */
const MENU_SHAPE = (
  <Button asChild variant="ghost" size="icon-sm" className="pointer-events-none">
    <span aria-hidden>
      <Skeleton className="size-4" />
    </span>
  </Button>
);

/** Each column's placeholder cell, by the column's name. */
const CELL_SHAPES: Record<string, ReactNode> = {
  name: NAME_SHAPE,
  status: <StandStatus active className={filledShape} />,
  actions: MENU_SHAPE,
};

const shapeColumns = (frames: Record<string, ColumnFrame>): DataTableShapeColumn[] =>
  Object.entries(frames).map(([id, frame]) => ({
    head: frame.header ? <WordsShape>{frame.header}</WordsShape> : null,
    meta: frame.meta,
    cell: CELL_SHAPES[id] ?? <LineShape className="w-16" />,
  }));

/** An admin's Add stand before the page knows who is signed in: the Button at its own size. */
export function AddStandShape() {
  return (
    <Button asChild className={filledShape}>
      <span data-shape="button" aria-hidden>
        <AddStandIcon aria-hidden />
        {ADD_STAND}
      </span>
    </Button>
  );
}

/**
 * The shape Stands and zones' placeholder draws: the one this device kept for the club
 * (placesShape.ts), else the first visit's; in index.html's first paint none (null), as every
 * part is drawn there and its stylesheet shows the ones the kept shape names. Read once, so a
 * placeholder never changes shape.
 */
function usePlacesShape(): PlacesShapeState | null {
  const firstPaint = useContext(InFirstPaint);
  const [shape] = useState(() =>
    firstPaint ? null : (rememberedPlacesShape() ?? PLACES_FIRST_VISIT),
  );
  return shape;
}

/**
 * A part of the placeholder (PLACES_SHAPE_PARTS) as `shape` draws it: in the first paint (null)
 * always, named for its stylesheet (PLACES_PART_ATTRIBUTE); else when the shape draws it.
 */
const placesPart = (shape: PlacesShapeState | null) => (name: PlacesShapePart, node: ReactNode) =>
  shape === null ? (
    <div key={name} {...{ [PLACES_PART_ATTRIBUTE]: name }}>
      {node}
    </div>
  ) : placesPartShown(name, shape) ? (
    <Fragment key={name}>{node}</Fragment>
  ) : null;

/**
 * Whether the placeholder draws an admin's Add stand in the page's header (the page's own
 * header while its lists load, StandsAndZones.tsx).
 */
export function usePlacesAdmin(): boolean {
  return usePlacesShape()?.admin ?? true;
}

/** Stands and zones' header while it loads: the title, the summary's lines and an admin's Add stand. */
export function PlacesHeaderShape() {
  const shape = usePlacesShape();
  return (
    <PageHeaderShape
      descriptionLines={PLACES_DESCRIPTION_LINES}
      actions={shape === null || shape.admin ? <AddStandShape /> : null}
      actionsPart={(row) => placesPart(shape)('add-stand', row)}
    />
  );
}

/**
 * Stands and zones' cards while they load: the same cards as the page, each with its header (the
 * Stands filter, an admin's Draw zone) and a row of its own table for each of the club's stands
 * and zones, or its empty state at none, in the shape this device kept for the club (the first
 * visit's when none), so the cards stand where they land. The first paint draws
 * PLACES_FIRST_PAINT_ROWS rows of each and its stylesheet hides those past the kept counts.
 */
export function PlacesListShape() {
  const shape = usePlacesShape();
  const part = placesPart(shape);
  const rows = (count: number | undefined) => count ?? PLACES_FIRST_PAINT_ROWS;
  return (
    <div data-shape="places-cards" className={PLACES_CARDS}>
      <PlacesCard
        name="stands"
        shape
        title={<WordsShape>Stands</WordsShape>}
        action={part(
          'stands-filter',
          // A block, not the field's inline box: an empty inline box would sit on the line's
          // baseline and stand taller than the field.
          <span className={cn('flex max-w-full', FILTER_WIDTH)}>
            <span
              data-shape="field"
              className={cn(fieldClasses, FILTER_HEIGHT, filledShape, 'block')}
            />
          </span>,
        )}
      >
        {part(
          'stands-table',
          <DataTableShape columns={shapeColumns(STAND_COLUMN_FRAMES)} rows={rows(shape?.stands)} />,
        )}
        {part('stands-empty-admin', <EmptyShape {...NO_STANDS} action={<AddStandShape />} />)}
        {part('stands-empty-member', <EmptyShape {...NO_STANDS} />)}
      </PlacesCard>
      <PlacesCard
        name="zones"
        shape
        title={<WordsShape>Zones</WordsShape>}
        action={part(
          'draw-zone',
          <Button asChild variant="outline" size="sm" className={filledShape}>
            <span data-shape="button" aria-hidden>
              <DrawZoneIcon aria-hidden />
              {DRAW_ZONE}
            </span>
          </Button>,
        )}
      >
        {part(
          'zones-table',
          <DataTableShape columns={shapeColumns(ZONE_COLUMN_FRAMES)} rows={rows(shape?.zones)} />,
        )}
        {part('zones-empty', <EmptyShape {...NO_ZONES} />)}
      </PlacesCard>
    </div>
  );
}

/** A table's empty state while it loads, as the page draws it (NO_STANDS, NO_ZONES). */
function EmptyShape(props: {
  icon: typeof TreePine;
  title: string;
  line: string;
  action?: ReactNode;
}) {
  return (
    <EmptyState icon={props.icon} title={props.title} titleAs="h3" action={props.action} shape>
      {props.line}
    </EmptyState>
  );
}
