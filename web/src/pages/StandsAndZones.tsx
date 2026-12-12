import {
  formatAcres,
  pluralize,
  type Club,
  type MapPack,
  type Member,
  type Property,
  type Stand,
  type Zone,
} from '@huntclub/shared';
import { Button } from '@huntclub/ui/components/button';
import { DataTable } from '@huntclub/ui/components/data-table';
import { cn } from '@huntclub/ui/lib/utils';
import { useEffect, useReducer, useState } from 'react';
import type { ClubApi } from '../api/types';
import { EmptyState } from '../components/EmptyState';
import { DescriptionShape } from '../components/PageHeader';
import { Loadable } from '../components/Loadable';
import { Page } from '../components/Page';
import { SearchInput } from '../components/SearchInput';
import { QUERIES } from '../components/queryCache';
import { isLoading, isOffline, useAsync } from '../components/useAsync';
import { useStoredMapStyle } from '../map/storedMapStyle';
import { editOnMyClub } from '../map/editIntent';
import { PAGE_GUTTERS, PLACES_GRID, PLACES_MAP_PANE } from '../shell/layout';
import { useMyMembership } from '../signedInUser';
import {
  ADD_STAND,
  AddStandIcon,
  AddStandShape,
  Count,
  DRAW_ZONE,
  DrawZoneIcon,
  FILTER_HEIGHT,
  FILTER_STANDS,
  FILTER_WIDTH,
  NO_STANDS,
  NO_ZONES,
  PLACES_CARDS,
  PLACES_DESCRIPTION_LINES,
  PlacesCard,
  usePlacesAdmin,
} from './placesCards';
import { rememberPlacesShape } from '../placesShape';
import { NO_LINKS, placeLinks } from './placeLinks';
import { PlacesMap } from './PlacesMap';
import { STAND_COLUMNS, ZONE_COLUMNS, type StandRow, type ZoneRow } from './placesTable';
import { placeRowProps, usePlaceRows, type Links, type PlaceListsProps } from './usePlaceRows';

/**
 * Both lists together (stand rows show their zone's name, zone rows count their stands), and
 * who is reading them. The club's map packs only add the offline picture under the map: without
 * them it is live.
 */
function usePlaces(api: ClubApi) {
  const places = useAsync(
    () =>
      Promise.all([
        api.listStands(),
        api.listZones(),
        api.getClub(),
        api.listMapPacks().catch((): MapPack[] => []),
        api.listMembers().catch((): Member[] => []),
        api.listProperties().catch((): Property[] => []),
      ] as const),
    [api],
    { keepLastOn: isOffline, cache: QUERIES.places, what: 'the stands and zones' },
  );
  const ready = places.status === 'ready' ? places.value : null;
  // Only club admins place stands and draw zones (the club API refuses anyone else too).
  const me = useMyMembership(ready?.[4]);
  // The club's shape (the role and the counts), for its next cold load's placeholder.
  useEffect(() => {
    if (ready && me)
      rememberPlacesShape(me.clubId, {
        admin: me.role === 'admin',
        stands: ready[0].length,
        zones: ready[1].length,
      });
  }, [ready, me]);
  return { places, ready, admin: me?.role === 'admin' };
}

/**
 * The club's stands and named zones (redesign spec 6.6): two tables beside the club's map, each
 * row linked to its place on the map. Stands are placed and zones drawn on My club's map (or in
 * the app at the spot): an admin's Add stand, Draw zone and Edit open that editor there. The
 * tables' pane is 640 at most (the spec's 600 plus room for the "Available" and "Ladder stand"
 * words, so the Stands table fits whole at 1280) and never more than 62% of the view.
 */
export function StandsAndZones(props: { api: ClubApi }) {
  const { places, ready, admin } = usePlaces(props.api);
  const [links, dispatch] = useReducer(placeLinks, NO_LINKS);
  // While the lists load, the header holds an admin's Add stand as the placeholder does.
  const keptAdmin = usePlacesAdmin();
  return (
    <div className={PLACES_GRID}>
      <div
        data-slot="places-list"
        className={cn(
          'min-w-0 docked:min-h-0 docked:overflow-y-auto short:min-h-0 short:overflow-y-auto',
          PAGE_GUTTERS,
        )}
      >
        {/* While the lists load, the summary and an admin's Add stand hold their places, as the
            first paint's placeholder does (placesCards.tsx), so the cards never move. */}
        <Page
          title="Stands and zones"
          description={
            ready ? (
              summary(ready[0], ready[1], ready[2])
            ) : (
              <DescriptionShape lines={PLACES_DESCRIPTION_LINES} />
            )
          }
          descriptionLines={PLACES_DESCRIPTION_LINES}
          actions={admin ? <AddStand /> : ready || !keptAdmin ? null : <AddStandShape />}
        >
          <Loadable state={places} skeleton="placesCards">
            {([stands, zones, , , , properties]) => (
              <PlaceLists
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
      <MapPane api={props.api} places={places} links={links} dispatch={dispatch} />
    </div>
  );
}

/** The club's map beside the tables, drawn once the lists load (their places are its places). */
function MapPane(props: Links & { api: ClubApi; places: ReturnType<typeof usePlaces>['places'] }) {
  const { places, links, dispatch } = props;
  const ready = places.status === 'ready' ? places.value : null;
  const mapStyle = useStoredMapStyle();
  return (
    <div
      data-slot="places-map"
      className={cn(PLACES_MAP_PANE, !ready && 'bg-(--map-style-ground)')}
      // Until the lists load, the pane fills with the style's own ground (UI review 2026-12-09).
      {...(ready ? {} : mapStyle)}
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
  );
}

/** Add stand: opens the stand editor on My club's map. */
function AddStand() {
  return (
    <Button onClick={() => editOnMyClub({ kind: 'stand', id: null })}>
      <AddStandIcon aria-hidden />
      {ADD_STAND}
    </Button>
  );
}

/** "3 stands and 2 zones on 640 acres. Every member's map has them." */
function summary(stands: readonly Stand[], zones: readonly Zone[], club: Club | null): string {
  const acres = club?.acreage === undefined ? '' : ` on ${formatAcres(club.acreage)}`;
  return `${pluralize(stands.length, 'stand')} and ${pluralize(zones.length, 'zone')}${acres}. Every member's map has them.`;
}

/** The two tables, Stands then Zones, each row linked to its place on the map. */
function PlaceLists(props: PlaceListsProps) {
  const { standRows, zoneRows, selected } = usePlaceRows(props);
  return (
    <div className={PLACES_CARDS}>
      <StandsCard rows={standRows} selected={selected('stand')} admin={props.admin} />
      <ZonesCard rows={zoneRows} selected={selected('zone')} admin={props.admin} />
    </div>
  );
}

/** The Stands card: its filter and table (or what to do while there are none). */
function StandsCard(props: { rows: StandRow[]; selected: string | null; admin: boolean }) {
  const { rows } = props;
  const [filter, setFilter] = useState('');
  return (
    <PlacesCard
      name="stands"
      title={
        <>
          Stands <Count n={rows.length} />
        </>
      }
      action={
        rows.length ? (
          <SearchInput
            label={FILTER_STANDS}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            wrapperClassName={FILTER_WIDTH}
            className={FILTER_HEIGHT}
          />
        ) : null
      }
    >
      {rows.length ? (
        <DataTable
          columns={STAND_COLUMNS}
          data={rows}
          caption="Stands"
          getRowId={(r) => `stand:${r.stand.id}`}
          selectedRowId={props.selected}
          rowProps={(r) => placeRowProps(r.place)}
          filterColumn="name"
          filterValue={filter}
          initialSorting={[{ id: 'name', desc: false }]}
          empty="No stands match."
        />
      ) : (
        <EmptyState
          icon={NO_STANDS.icon}
          title={NO_STANDS.title}
          titleAs="h3"
          action={props.admin ? <AddStand /> : null}
        >
          {NO_STANDS.line}
        </EmptyState>
      )}
    </PlacesCard>
  );
}

/** The Zones card: an admin's Draw zone and the table (or what to do while there are none). */
function ZonesCard(props: { rows: ZoneRow[]; selected: string | null; admin: boolean }) {
  const { rows } = props;
  return (
    <PlacesCard
      name="zones"
      title={
        <>
          Zones <Count n={rows.length} />
        </>
      }
      action={
        props.admin ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => editOnMyClub({ kind: 'zone', id: null })}
          >
            <DrawZoneIcon aria-hidden />
            {DRAW_ZONE}
          </Button>
        ) : null
      }
    >
      {rows.length ? (
        <DataTable
          columns={ZONE_COLUMNS}
          data={rows}
          caption="Zones"
          getRowId={(r) => `zone:${r.zone.id}`}
          selectedRowId={props.selected}
          rowProps={(r) => placeRowProps(r.place)}
          initialSorting={[{ id: 'name', desc: false }]}
        />
      ) : (
        <EmptyState icon={NO_ZONES.icon} title={NO_ZONES.title} titleAs="h3">
          {NO_ZONES.line}
        </EmptyState>
      )}
    </PlacesCard>
  );
}
