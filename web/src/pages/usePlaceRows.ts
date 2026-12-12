import {
  shapeAcres,
  STAND_STATUS_LABELS,
  STAND_TYPE_LABELS,
  standZoneId,
  type Property,
  type Stand,
  type Zone,
  zoneFindings,
  type ZoneFinding,
} from '@huntclub/shared';
import { useEffect, useRef } from 'react';
import { editOnMyClub } from '../map/editIntent';
import {
  hotPlaces,
  samePlace,
  type PlaceKind,
  type PlaceLinkAction,
  type PlaceLinks,
} from './placeLinks';
import type { PlaceRow, StandRow, ZoneRow } from './placesTable';

/** The tables' and the map's shared links: what is selected, hot or revealed, and the dispatch. */
export type Links = { links: PlaceLinks; dispatch: (action: PlaceLinkAction) => void };

export type PlaceListsProps = Links & {
  stands: readonly Stand[];
  zones: readonly Zone[];
  properties: readonly Property[];
  admin: boolean;
};

/** A place picked on the map: its row scrolls into view. Returns the rows' name buttons by place. */
function useRevealRow(links: PlaceLinks) {
  const names = useRef(new Map<string, HTMLButtonElement>());
  useEffect(() => {
    if (!links.reveal) return;
    const { kind, id } = links.reveal.ref;
    // The whole row (its name, its second line and its Badge), not just the name's button.
    const name = names.current.get(`${kind}:${id}`);
    (name?.closest('tr, li') ?? name)?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- scrolls once per reveal (its seq), not on every render that passes a new reveal object
  }, [links.reveal?.seq]);
  return names;
}

/**
 * The Stands and Zones tables' rows, each linked to its place on the map: its name's button,
 * whether it is hot or selected, and pointing at it lights the place up.
 */
export function usePlaceRows(props: PlaceListsProps) {
  const { stands, zones, links, dispatch, admin } = props;
  // Zones saved before the zone rule that break it, flagged for the admins who can fix them.
  const findings = admin ? zoneFindings(props.properties, zones) : new Map<string, ZoneFinding>();
  const hot = hotPlaces(links);
  const names = useRevealRow(links);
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
      edit: admin ? () => editOnMyClub({ kind, id }) : null,
      hover: (on) => dispatch({ type: 'hover', ref: on ? ref : null, from: 'list' }),
    };
  };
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
  return { standRows, zoneRows, selected };
}

/** A row's own props: hot while its place is, and pointing at it lights the place up. */
export const placeRowProps = (place: PlaceRow) => ({
  'data-hot': place.hot ? '' : undefined,
  // Under the phone's map band, a row scrolled to from the map stops below it.
  className:
    'relative scroll-mt-[calc(40dvh+8px)] data-hot:bg-accent docked:scroll-mt-0 short:scroll-mt-0',
  onPointerEnter: () => place.hover(true),
  onPointerLeave: () => place.hover(false),
});
