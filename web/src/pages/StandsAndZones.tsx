import { SHORT_MEDIA } from '@huntclub/design';
import {
  formatAcres,
  pluralize,
  polygonBounds,
  polygonRings,
  ringsLabelPoint,
  shapeAcres,
  STAND_STATUS_LABELS,
  STAND_TYPE_LABELS,
  UNKNOWN_VALUE,
  type Zone,
  type Club,
  type MapPack,
  type Member,
  type Property,
  type Stand,
  standZoneId,
  zoneStandsLabel,
  FIX_THIS_ZONE,
  zoneFindings,
  zoneProblemWords,
  type ZoneFinding,
} from '@huntclub/shared';
import { Badge } from '@huntclub/ui/components/badge';
import { Button } from '@huntclub/ui/components/button';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@huntclub/ui/components/card';
import { DataTable, type DataTableColumn } from '@huntclub/ui/components/data-table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@huntclub/ui/components/dropdown-menu';
import { useMediaQuery } from '@huntclub/ui/hooks/use-media-query';
import { focusRing } from '@huntclub/ui/lib/styles';
import { cn } from '@huntclub/ui/lib/utils';
import { Ellipsis, MapPin, Pentagon, Plus, Settings, TreePine, TriangleAlert } from 'lucide-react';
import { useEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import type { ClubApi } from '../api/types';
import { EmptyState } from '../components/EmptyState';
import { Loadable } from '../components/Loadable';
import { Page } from '../components/Page';
import { SearchInput } from '../components/SearchInput';
import { standIcon } from '../components/standIcons';
import { StandStatus } from '../components/StandStatus';
import { isLoading, isOffline, useAsync } from '../components/useAsync';
import { useClubBasemap } from '../map/basemap';
import { ZoneShape as ZoneOutline, ClubMap, restPadding } from '../map/ClubMap';
import { requestEdit, type EditIntent } from '../map/editIntent';
import { fitPlan, planBounds, ringsPath } from '../map/plan';
import { PAGE_GUTTERS } from '../shell/layout';
import { HOME_PATH, pageHref, PAGES } from '../shell/routes';
import { useMyMembership } from '../signedInUser';
import {
  hotPlaces,
  NO_LINKS,
  placeLinks,
  samePlace,
  type PlaceKind,
  type PlaceLinkAction,
  type PlaceLinks,
  type PlaceRef,
} from './placeLinks';

/** Where the web edits them: My club's map (its name from the routes). */
const MY_CLUB = PAGES.find((p) => p.path === HOME_PATH)!.label;

/** Opens an editor on My club's map (Stands and zones has none of its own). */
function editOnMyClub(intent: EditIntent) {
  requestEdit(intent);
  window.location.hash = pageHref(HOME_PATH);
}

/**
 * The club's stands and named zones (redesign spec 6.6): two tables beside the club's map, each
 * row linked to its place on the map. Stands are placed and zones drawn on My club's map (or in
 * the app at the spot): an admin's Add stand, Draw zone and Edit open that editor there. The
 * tables' pane is 640 at most (the spec's 600 plus room for the "Available" and "Ladder stand"
 * words, so the Stands table fits whole at 1280) and never more than 62% of the view.
 */
export function StandsAndZones(props: { api: ClubApi }) {
  // Both lists together: stand rows show their zone's name, zone rows count their stands.
  // The club's map packs only add the offline picture under the map: without them it is live.
  const places = useAsync(
    () =>
      Promise.all([
        props.api.listStands(),
        props.api.listZones(),
        props.api.getClub(),
        props.api.listMapPacks().catch((): MapPack[] => []),
        props.api.listMembers().catch((): Member[] => []),
        props.api.listProperties().catch((): Property[] => []),
      ] as const),
    [props.api],
    { keepLastOn: isOffline, cache: 'places' },
  );
  const [links, dispatch] = useReducer(placeLinks, NO_LINKS);
  const ready = places.status === 'ready' ? places.value : null;
  // Only club admins place stands and draw zones (the club API refuses anyone else too).
  const admin = useMyMembership(ready?.[4])?.role === 'admin';

  return (
    <div className="grid docked:h-(--shell-view-height) docked:grid-cols-[minmax(0,min(640px,62%))_minmax(0,1fr)] short:h-(--shell-view-height) short:grid-cols-[min(var(--map-chrome-sheet-side-width),50%)_minmax(0,1fr)]">
      <div
        data-slot="places-list"
        className={cn(
          'min-w-0 docked:min-h-0 docked:overflow-y-auto short:min-h-0 short:overflow-y-auto',
          PAGE_GUTTERS,
        )}
      >
        <Page
          title="Stands and zones"
          description={ready ? summary(ready[0], ready[1], ready[2]) : null}
          actions={
            admin ? (
              <Button onClick={() => editOnMyClub({ kind: 'stand', id: null })}>
                <Plus aria-hidden />
                Add stand
              </Button>
            ) : null
          }
        >
          <Loadable state={places} skeleton="table">
            {([stands, zones, , , , properties]) => (
              <Lists
                stands={stands}
                zones={zones}
                properties={properties}
                admin={admin}
                links={links}
                dispatch={dispatch}
              />
            )}
          </Loadable>
        </Page>
      </div>
      <div
        data-slot="places-map"
        className={cn(MAP_PANE, !ready && 'bg-(--color-map-ground)')}
        // The map draws what the lists show: still loading while they are.
        aria-busy={isLoading(places) || undefined}
      >
        {ready ? (
          <PlacesMap
            stands={ready[0]}
            zones={ready[1]}
            packs={ready[3]}
            properties={ready[5]}
            searchAddress={props.api.searchAddress}
            links={links}
            dispatch={dispatch}
          />
        ) : null}
      </div>
    </div>
  );
}

/**
 * The map pane: a band over the lists on a phone (sticky, so a row tapped shows its place), the
 * right pane beside them on a desktop or a phone on its side, 1 px `--border` between. The map's
 * ground holds its place while the lists load.
 */
const MAP_PANE =
  'sticky top-0 z-2 order-first h-[40dvh] border-b border-border docked:static docked:order-none docked:h-auto docked:min-h-0 docked:border-b-0 docked:border-l short:static short:order-none short:h-auto short:min-h-0 short:border-b-0 short:border-l';

/** "3 stands and 2 zones on 640 acres. Every member's map has them." */
function summary(stands: readonly Stand[], zones: readonly Zone[], club: Club | null): string {
  const acres = club?.acreage === undefined ? '' : ` on ${formatAcres(club.acreage)}`;
  return `${pluralize(stands.length, 'stand')} and ${pluralize(zones.length, 'zone')}${acres}. Every member's map has them.`;
}

type Links = { links: PlaceLinks; dispatch: (action: PlaceLinkAction) => void };

function PlacesMap(
  props: Links & {
    stands: readonly Stand[];
    zones: readonly Zone[];
    packs: readonly MapPack[];
    properties: readonly Property[];
    searchAddress: ClubApi['searchAddress'];
  },
) {
  const { stands, zones, links, dispatch } = props;
  // The same picture as My club's map: the layers chosen there, over the pack.
  const { layers, setLayers, packs, saved } = useClubBasemap(props.packs);
  const hot = hotPlaces(links);
  const selected = links.selected?.kind === 'stand' ? links.selected.id : null;
  const ref = (kind: PlaceKind, id: string): PlaceRef => ({ kind, id });
  // The property fills the map; on a phone on its side, as closely as My club's map at rest.
  const pad = restPadding(useMediaQuery(SHORT_MEDIA));
  const focus = links.focus;
  const focusKey = focus && `${focus.ref.kind}:${focus.ref.id}:${focus.seq}`;
  // A zone's row selected fits the map to the zone; a stand's centres it; a row hovered brings
  // its place into view only when it is off the map.
  const fitZone =
    focus?.centre && focus.ref.kind === 'zone' ? zones.find((a) => a.id === focus.ref.id) : null;
  const focusAt = focus && !fitZone ? placePoint(focus.ref, stands, zones) : null;
  return (
    <ClubMap
      className="h-full"
      properties={props.properties.filter((p) => p.active !== false)}
      zones={zones}
      stands={stands}
      layers={layers}
      onLayersChange={setLayers}
      savedBasemaps={saved}
      packs={packs}
      interactive
      searchAddress={props.searchAddress}
      label={`Map of the club: ${pluralize(zones.length, 'zone')} and ${pluralize(stands.length, 'stand')}. Pick a stand or a zone name to find it in the tables.`}
      empty={{
        title: 'Nothing to draw yet',
        line: `Place stands and draw zones on the ${MY_CLUB} map or in the app.`,
      }}
      selectedStandId={selected}
      hotStandId={hot.stand}
      hotZoneId={hot.zone}
      onStandSelect={(s) => dispatch({ type: 'select', ref: ref('stand', s.id), from: 'map' })}
      onStandHover={(s) => dispatch({ type: 'hover', ref: s && ref('stand', s.id), from: 'map' })}
      onZoneSelect={(a) => dispatch({ type: 'select', ref: ref('zone', a.id), from: 'map' })}
      onZoneHover={(a) => dispatch({ type: 'hover', ref: a && ref('zone', a.id), from: 'map' })}
      insets={{ top: pad, right: pad, bottom: pad, left: pad }}
      fit={fitZone && focusKey ? { key: focusKey, bounds: polygonBounds(fitZone.boundary) } : null}
      focus={
        focus && focusAt && focusKey
          ? { key: focusKey, at: focusAt, top: pad, ifHidden: !focus.centre }
          : null
      }
    />
  );
}

/** Where a place is on the map: a stand's spot, or where its zone's name goes (a row hovered). */
function placePoint(
  ref: PlaceRef,
  stands: readonly Stand[],
  zones: readonly Zone[],
): [number, number] | null {
  if (ref.kind === 'stand') {
    const stand = stands.find((s) => s.id === ref.id);
    return stand ? [stand.lon, stand.lat] : null;
  }
  const zone = zones.find((a) => a.id === ref.id);
  return zone ? ringsLabelPoint(polygonRings(zone.boundary)) : null;
}

/** One place's row: its name selects it, pointing at the row lights it up on the map. */
interface PlaceRow {
  hot: boolean;
  selected: boolean;
  nameRef: (el: HTMLButtonElement | null) => void;
  select: () => void;
  hover: (on: boolean) => void;
}

/** A row's data, with its link to the map and whether this admin may edit it. */
interface Linked {
  place: PlaceRow;
  admin: boolean;
}

interface StandRow extends Linked {
  stand: Stand;
  type: string;
  zone: string;
  status: string;
  active: boolean;
}

interface ZoneRow extends Linked {
  zone: Zone;
  standCount: number;
  acres: number;
  /** For an admin, what is wrong with a zone saved before the zone rule (kept, to fix). */
  finding: ZoneFinding | undefined;
}

function Lists(
  props: Links & {
    stands: readonly Stand[];
    zones: readonly Zone[];
    properties: readonly Property[];
    admin: boolean;
  },
) {
  const { stands, zones, links, dispatch, admin } = props;
  // Zones saved before the zone rule that break it, flagged for the admins who can fix them.
  const findings = admin ? zoneFindings(props.properties, zones) : new Map<string, ZoneFinding>();
  const hot = hotPlaces(links);
  const [filter, setFilter] = useState('');
  // A place picked on the map: its row scrolls into view.
  const names = useRef(new Map<string, HTMLButtonElement>());
  useEffect(() => {
    if (!links.reveal) return;
    const { kind, id } = links.reveal.ref;
    // The whole row (its name, its second line and its Badge), not just the name's button.
    const name = names.current.get(`${kind}:${id}`);
    (name?.closest('tr, li') ?? name)?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, [links.reveal?.seq]);
  const row = (kind: PlaceKind, id: string): PlaceRow => {
    const ref = { kind, id };
    return {
      hot: hot[kind] === id,
      selected: samePlace(links.selected, ref),
      nameRef: (el) => {
        if (el) names.current.set(`${kind}:${id}`, el);
        else names.current.delete(`${kind}:${id}`);
      },
      select: () => dispatch({ type: 'select', ref, from: 'list' }),
      hover: (on) => dispatch({ type: 'hover', ref: on ? ref : null, from: 'list' }),
    };
  };
  const rowProps = (place: PlaceRow) => ({
    'data-hot': place.hot ? '' : undefined,
    // Under the phone's map band, a row scrolled to from the map stops below it.
    className:
      'relative scroll-mt-[calc(40dvh+8px)] data-hot:bg-accent docked:scroll-mt-0 short:scroll-mt-0',
    onPointerEnter: () => place.hover(true),
    onPointerLeave: () => place.hover(false),
  });
  // Each stand's zone is where it stands (the shared rule), never stored.
  const zoneOfStand = new Map(stands.map((s) => [s.id, standZoneId(s, zones)]));
  const standRows: StandRow[] = stands.map((stand) => ({
    place: row('stand', stand.id),
    admin,
    stand,
    type: STAND_TYPE_LABELS[stand.type],
    zone: zones.find((a) => a.id === zoneOfStand.get(stand.id))?.name ?? '',
    status: stand.active ? STAND_STATUS_LABELS.open : STAND_STATUS_LABELS.closed,
    active: stand.active,
  }));
  const zoneRows: ZoneRow[] = zones.map((zone) => ({
    place: row('zone', zone.id),
    admin,
    zone,
    standCount: stands.filter((s) => zoneOfStand.get(s.id) === zone.id).length,
    acres: shapeAcres(zone.boundary),
    finding: findings.get(zone.id),
  }));
  const selected = (kind: PlaceKind) =>
    links.selected?.kind === kind ? `${kind}:${links.selected.id}` : null;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <Card>
        <CardHeader className="items-center">
          <CardTitle role="heading" aria-level={2}>
            Stands <Count n={stands.length} />
          </CardTitle>
          {stands.length ? (
            <CardAction className="self-center">
              <SearchInput
                label="Filter stands"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                wrapperClassName="w-[220px]"
                className="h-control-sm"
              />
            </CardAction>
          ) : null}
        </CardHeader>
        <CardContent className="px-0">
          {stands.length ? (
            <DataTable
              columns={STAND_COLUMNS}
              data={standRows}
              caption="Stands"
              getRowId={(r) => `stand:${r.stand.id}`}
              selectedRowId={selected('stand')}
              rowProps={(r) => rowProps(r.place)}
              filterColumn="name"
              filterValue={filter}
              initialSorting={[{ id: 'name', desc: false }]}
              empty="No stands match."
            />
          ) : (
            <EmptyState
              icon={TreePine}
              title="No stands yet"
              titleAs="h3"
              action={
                admin ? (
                  <Button onClick={() => editOnMyClub({ kind: 'stand', id: null })}>
                    <Plus aria-hidden />
                    Add stand
                  </Button>
                ) : null
              }
            >
              Add the stands members check in at. Stands are optional.
            </EmptyState>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="items-center">
          <CardTitle role="heading" aria-level={2}>
            Zones <Count n={zones.length} />
          </CardTitle>
          {admin ? (
            <CardAction className="self-center">
              <Button
                variant="outline"
                size="sm"
                onClick={() => editOnMyClub({ kind: 'zone', id: null })}
              >
                <Pentagon aria-hidden />
                Draw zone
              </Button>
            </CardAction>
          ) : null}
        </CardHeader>
        <CardContent className="px-0">
          {zones.length ? (
            <DataTable
              columns={ZONE_COLUMNS}
              data={zoneRows}
              caption="Zones"
              getRowId={(r) => `zone:${r.zone.id}`}
              selectedRowId={selected('zone')}
              rowProps={(r) => rowProps(r.place)}
              initialSorting={[{ id: 'name', desc: false }]}
            />
          ) : (
            <EmptyState icon={Pentagon} title="No zones yet" titleAs="h3">
              Draw zones to split the property into named parts, like North 40 or Creek Bottom.
            </EmptyState>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/** A Card title's count: muted, tabular. */
const Count = ({ n }: { n: number }) => (
  <span className="text-muted-foreground tabular-nums">{n}</span>
);

const muted = (text: string) => <span className="text-muted-foreground">{text}</span>;

/**
 * A row's name: a button that selects the place (the map centres on a stand or fits a zone, and
 * the row stays in view), stretched over its row so the whole row takes the click.
 */
function PlaceName(props: { place: PlaceRow; mark: ReactNode; name: string }) {
  const { place } = props;
  return (
    <button
      ref={place.nameRef}
      type="button"
      aria-pressed={place.selected}
      onClick={place.select}
      onFocus={() => place.hover(true)}
      onBlur={() => place.hover(false)}
      className={cn(
        'flex min-w-0 items-center gap-2.5 rounded-sm text-left text-body font-medium text-foreground after:absolute after:inset-0',
        focusRing,
      )}
    >
      {props.mark}
      <span className="truncate">{props.name}</span>
    </button>
  );
}

/** The 28 type tile: `--secondary` with the 16 icon (a stand's type, a zone's own outline). */
const Tile = ({ children }: { children: ReactNode }) => (
  <span className="grid size-7 shrink-0 place-items-center rounded-md bg-secondary text-secondary-foreground [&_svg:not([class*='size-'])]:size-4">
    {children}
  </span>
);

/** The actions menu over its stretched row (raised above the name's hit area). */
function PlaceMenu(props: { name: string; place: PlaceRow; edit: EditIntent | null }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className="relative z-[1]"
          aria-label={`Actions for ${props.name}`}
        >
          <Ellipsis aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>{props.name}</DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => (props.place.selected ? null : props.place.select())}>
          <MapPin aria-hidden />
          Show on the map
        </DropdownMenuItem>
        {props.edit ? (
          <DropdownMenuItem onSelect={() => editOnMyClub(props.edit!)}>
            <Settings aria-hidden />
            Edit on {MY_CLUB}
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// Module constants: a column's cell is a component to React, so a new one each render would
// remount every row (losing the scroll target and the pointer under it).
const STAND_COLUMNS: DataTableColumn<StandRow>[] = [
  {
    id: 'name',
    accessorFn: (r) => r.stand.name,
    header: 'Name',
    filterFn: 'includesString',
    meta: { stack: 'title' },
    cell: ({ row: { original: r } }) => {
      const Icon = standIcon(r.stand.type);
      return (
        <PlaceName
          place={r.place}
          name={r.stand.name}
          mark={
            <Tile>
              <Icon aria-hidden />
            </Tile>
          }
        />
      );
    },
  },
  { accessorKey: 'type', header: 'Type', cell: ({ row: { original: r } }) => muted(r.type) },
  {
    accessorKey: 'zone',
    header: 'Zone',
    // No zone: a muted "—" holds the cell (the stacked row leaves the part out instead).
    cell: ({ row: { original: r } }) =>
      r.zone ? (
        muted(r.zone)
      ) : (
        <span className="text-muted-foreground">
          <span aria-hidden>{UNKNOWN_VALUE}</span>
          <span className="sr-only">No zone</span>
        </span>
      ),
  },
  {
    accessorKey: 'status',
    header: 'Status',
    // Stacked: after the type and zone, so the top row keeps the name and its menu.
    meta: { stack: 'badge' },
    cell: ({ row: { original: r } }) => <StandStatus active={r.active} />,
  },
  {
    id: 'actions',
    header: () => <span className="sr-only">Actions</span>,
    enableSorting: false,
    meta: { stack: 'end', fit: true },
    cell: ({ row: { original: r } }) => (
      <PlaceMenu
        name={r.stand.name}
        place={r.place}
        edit={r.admin ? { kind: 'stand', id: r.stand.id } : null}
      />
    ),
  },
];

const ZONE_COLUMNS: DataTableColumn<ZoneRow>[] = [
  {
    id: 'name',
    accessorFn: (r) => r.zone.name,
    header: 'Name',
    meta: { stack: 'title' },
    cell: ({ row: { original: r } }) => (
      <PlaceName
        place={r.place}
        name={r.zone.name}
        mark={
          <Tile>
            <ZoneMark zone={r.zone} />
          </Tile>
        }
      />
    ),
  },
  {
    accessorKey: 'standCount',
    header: 'Stands',
    meta: { numeric: true },
    cell: ({ row: { original: r } }) => zoneStandsLabel(r.standCount),
  },
  {
    accessorKey: 'acres',
    header: 'Size',
    meta: { numeric: true },
    // With its unit, so a stacked row reads "No stands in it · 3 acres".
    cell: ({ row: { original: r } }) => formatAcres(r.acres),
  },
  {
    id: 'fix',
    header: () => <span className="sr-only">{FIX_THIS_ZONE}</span>,
    enableSorting: false,
    meta: { stack: 'badge' },
    // Kept as it was saved, never deleted: the admin redraws it on My club.
    cell: ({ row: { original: r } }) =>
      r.finding ? (
        <span className="grid gap-1">
          <Badge variant="warning">
            <TriangleAlert aria-hidden />
            {FIX_THIS_ZONE}
          </Badge>
          <span className="text-body text-muted-foreground">{zoneProblemWords(r.finding)}</span>
        </span>
      ) : null,
  },
  {
    id: 'actions',
    header: () => <span className="sr-only">Actions</span>,
    enableSorting: false,
    meta: { stack: 'end', fit: true },
    cell: ({ row: { original: r } }) => (
      <PlaceMenu
        name={r.zone.name}
        place={r.place}
        edit={r.admin ? { kind: 'zone', id: r.zone.id } : null}
      />
    ),
  },
];

/** The tile's box, in px, and the room kept around the shape inside it. */
const SHAPE = { size: 28, pad: 4 } as const;

/** A zone's own outline, drawn as the map draws it (dashed), so the row reads like its place. */
function ZoneMark(props: { zone: Zone }) {
  const bounds = planBounds({ zones: [props.zone], stands: [] });
  const { size, pad } = SHAPE;
  const d = bounds
    ? ringsPath(
        polygonRings(props.zone.boundary),
        fitPlan(bounds, size, size, { top: pad, right: pad, bottom: pad, left: pad }),
      )
    : '';
  return (
    <svg
      className="size-7"
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      aria-hidden="true"
    >
      <ZoneOutline d={d} />
    </svg>
  );
}
