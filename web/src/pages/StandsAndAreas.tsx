import { ICON_SIZE, SHORT_MEDIA } from '@huntclub/design';
import {
  pluralize,
  polygonBounds,
  polygonRings,
  ringsLabelPoint,
  STAND_TYPE_LABELS,
  type Area,
  type Club,
  type MapPack,
  type Stand,
} from '@huntclub/shared';
import { MapPin } from 'lucide-react';
import { useEffect, useReducer, useRef, type ReactNode } from 'react';
import type { ClubApi } from '../api/types';
import { Loadable } from '../components/Loadable';
import { Page } from '../components/Page';
import { standIcon } from '../components/standIcons';
import { StandStatus } from '../components/StandStatus';
import { isOffline, useAsync } from '../components/useAsync';
import { useMediaQuery } from '../components/useMediaQuery';
import { EmptyState } from '../components/ui';
import { cx } from '../components/ui/cx';
import { useClubBasemap } from '../map/basemap';
import { AreaShape as AreaOutline, ClubMap, restPadding } from '../map/ClubMap';
import { fitPlan, planBounds, ringsPath } from '../map/plan';
import { HOME_PATH, PAGES } from '../shell/routes';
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
const ON_THE_MAP = `on the ${PAGES.find((p) => p.path === HOME_PATH)!.label} map`;

const byName = <T extends { name: string }>(list: readonly T[]) =>
  [...list].sort((a, b) => a.name.localeCompare(b.name));

/**
 * The club's stands and named areas: the list beside the club's map (docs/DESIGN.md "The map
 * is the page"), each row linked to its place on the map. They are placed and drawn on My
 * club's map, or in the app at the spot; this page finds them.
 */
export function StandsAndAreas(props: { api: ClubApi }) {
  // Both lists together: stand rows show their area's name, area rows count their stands.
  // The club's map packs only add the offline picture under the map: without them it is live.
  const places = useAsync(
    () =>
      Promise.all([
        props.api.listStands(),
        props.api.listAreas(),
        props.api.getClub(),
        props.api.listMapPacks().catch((): MapPack[] => []),
      ] as const),
    [props.api],
    { keepLastOn: isOffline },
  );
  const [links, dispatch] = useReducer(placeLinks, NO_LINKS);
  const ready = places.status === 'ready' ? places.value : null;

  return (
    <div className="places">
      <div className="places__list">
        <Page
          title="Stands and areas"
          description={`Add and edit them ${ON_THE_MAP} or in the app.`}
        >
          <Loadable state={places} skeleton="table">
            {([stands, areas]) => (
              <Lists stands={stands} areas={areas} links={links} dispatch={dispatch} />
            )}
          </Loadable>
        </Page>
      </div>
      {ready ? (
        <PlacesMap
          stands={ready[0]}
          areas={ready[1]}
          club={ready[2]}
          packs={ready[3]}
          links={links}
          dispatch={dispatch}
        />
      ) : (
        // The map's ground holds its place while the lists load.
        <div className="places__map bg-(color:--color-map-ground)" aria-hidden="true" />
      )}
    </div>
  );
}

type Links = { links: PlaceLinks; dispatch: (action: PlaceLinkAction) => void };

function PlacesMap(
  props: Links & {
    stands: readonly Stand[];
    areas: readonly Area[];
    club: Club | null;
    packs: readonly MapPack[];
  },
) {
  const { stands, areas, links, dispatch } = props;
  // The same picture as My club's map: live tiles of the basemap chosen there, over the pack.
  const { live, setLive, basemap } = useClubBasemap(props.packs);
  const hot = hotPlaces(links);
  const selected = links.selected?.kind === 'stand' ? links.selected.id : null;
  const ref = (kind: PlaceKind, id: string): PlaceRef => ({ kind, id });
  // The property fills the map; on a phone on its side, as closely as My club's map at rest.
  const pad = restPadding(useMediaQuery(SHORT_MEDIA));
  const focus = links.focus;
  const focusKey = focus && `${focus.ref.kind}:${focus.ref.id}:${focus.seq}`;
  // An area's row selected fits the map to the area; a stand's centres it; a row hovered brings
  // its place into view only when it is off the map.
  const fitArea =
    focus?.centre && focus.ref.kind === 'area' ? areas.find((a) => a.id === focus.ref.id) : null;
  const focusAt = focus && !fitArea ? placePoint(focus.ref, stands, areas) : null;
  return (
    <ClubMap
      className="places__map"
      boundary={props.club?.boundary}
      areas={areas}
      stands={stands}
      live={live}
      onLiveChange={setLive}
      basemap={basemap}
      interactive
      label={`Map of the club: ${pluralize(areas.length, 'area')} and ${pluralize(stands.length, 'stand')}. Pick a stand or an area name to find it in the list.`}
      empty={{
        title: 'Nothing to draw yet',
        line: `Place stands and draw areas ${ON_THE_MAP} or in the app.`,
      }}
      selectedStandId={selected}
      hotStandId={hot.stand}
      hotAreaId={hot.area}
      onStandSelect={(s) => dispatch({ type: 'select', ref: ref('stand', s.id), from: 'map' })}
      onStandHover={(s) => dispatch({ type: 'hover', ref: s && ref('stand', s.id), from: 'map' })}
      onAreaSelect={(a) => dispatch({ type: 'select', ref: ref('area', a.id), from: 'map' })}
      onAreaHover={(a) => dispatch({ type: 'hover', ref: a && ref('area', a.id), from: 'map' })}
      insets={{ top: pad, right: pad, bottom: pad, left: pad }}
      fit={fitArea && focusKey ? { key: focusKey, bounds: polygonBounds(fitArea.boundary) } : null}
      focus={
        focus && focusAt && focusKey
          ? { key: focusKey, at: focusAt, top: pad, ifHidden: !focus.centre }
          : null
      }
    />
  );
}

/** Where a place is on the map: a stand's spot, or where its area's name goes (a row hovered). */
function placePoint(
  ref: PlaceRef,
  stands: readonly Stand[],
  areas: readonly Area[],
): [number, number] | null {
  if (ref.kind === 'stand') {
    const stand = stands.find((s) => s.id === ref.id);
    return stand ? [stand.lon, stand.lat] : null;
  }
  const area = areas.find((a) => a.id === ref.id);
  return area ? ringsLabelPoint(polygonRings(area.boundary)) : null;
}

function Lists(props: Links & { stands: readonly Stand[]; areas: readonly Area[] }) {
  const { stands, areas, links, dispatch } = props;
  const hot = hotPlaces(links);
  // A place picked on the map: its row scrolls into view.
  const rows = useRef(new Map<string, HTMLButtonElement>());
  useEffect(() => {
    if (!links.reveal) return;
    const { kind, id } = links.reveal.ref;
    rows.current.get(`${kind}:${id}`)?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, [links.reveal?.seq]);
  const row = (kind: PlaceKind, id: string) => {
    const ref = { kind, id };
    return {
      hot: hot[kind] === id,
      selected: samePlace(links.selected, ref),
      buttonRef: (el: HTMLButtonElement | null) => {
        if (el) rows.current.set(`${kind}:${id}`, el);
        else rows.current.delete(`${kind}:${id}`);
      },
      onSelect: () => dispatch({ type: 'select', ref, from: 'list' }),
      onHover: (on: boolean) => dispatch({ type: 'hover', ref: on ? ref : null, from: 'list' }),
    };
  };
  const areaName = (id?: string) => areas.find((a) => a.id === id)?.name;
  return (
    <>
      <h2 className="section-title">
        Stands <span className="section-title__count text-readout-inline">{stands.length}</span>
      </h2>
      {stands.length ? (
        <ul className="place-list" aria-label="Stands">
          {byName(stands).map((stand) => {
            const Icon = standIcon(stand.type);
            const area = areaName(stand.areaId);
            return (
              <PlaceCard
                key={stand.id}
                {...row('stand', stand.id)}
                mark={
                  <span className="place__mark">
                    <Icon size={ICON_SIZE.md} aria-hidden />
                  </span>
                }
                name={stand.name}
                detail={[STAND_TYPE_LABELS[stand.type], area].filter(Boolean).join(' · ')}
                // Open is the default (offered at check-in): only a closed stand says so.
                status={stand.active ? null : <StandStatus active={false} />}
              />
            );
          })}
        </ul>
      ) : (
        <EmptyState icon={MapPin} title="No stands yet" titleAs="h3">
          Add stands {ON_THE_MAP}, or in the app standing at the spot.
        </EmptyState>
      )}
      <h2 className="section-title">
        Areas <span className="section-title__count text-readout-inline">{areas.length}</span>
      </h2>
      {areas.length ? (
        <ul className="place-list" aria-label="Areas">
          {byName(areas).map((area) => (
            <PlaceCard
              key={area.id}
              {...row('area', area.id)}
              mark={<AreaShape area={area} />}
              name={area.name}
              detail={pluralize(stands.filter((s) => s.areaId === area.id).length, 'stand')}
            />
          ))}
        </ul>
      ) : (
        <EmptyState icon={MapPin} title="No areas yet" titleAs="h3">
          Draw areas {ON_THE_MAP} or in the app to split the property into named parts.
        </EmptyState>
      )}
    </>
  );
}

/**
 * One stand or area: its mark, name and what it is, and a status only when it is not the
 * usual. The whole row is one button: it selects the place (the map centres on a stand or fits
 * an area, and the row stays in view), and pointing at it lights the place up on the map.
 */
function PlaceCard(props: {
  mark: ReactNode;
  name: string;
  detail: string;
  status?: ReactNode;
  hot: boolean;
  selected: boolean;
  buttonRef: (el: HTMLButtonElement | null) => void;
  onSelect: () => void;
  onHover: (on: boolean) => void;
}) {
  return (
    <li>
      <button
        ref={props.buttonRef}
        type="button"
        className={cx('place-card', props.hot && 'place-card--hot')}
        aria-pressed={props.selected}
        onClick={props.onSelect}
        onPointerEnter={() => props.onHover(true)}
        onPointerLeave={() => props.onHover(false)}
        onFocus={() => props.onHover(true)}
        onBlur={() => props.onHover(false)}
      >
        {props.mark}
        <span className="place-card__text">
          <span className="place-card__name">{props.name}</span>
          <span className="place-card__detail">{props.detail}</span>
        </span>
        {props.status ?? null}
      </button>
    </li>
  );
}

/** The mark's box, in px, and the room kept around the shape inside it. */
const SHAPE = { size: 32, pad: 4 } as const;

/** An area's own outline, drawn as the map draws it (dotted), so the row reads like its place. */
function AreaShape(props: { area: Area }) {
  const bounds = planBounds({ areas: [props.area], stands: [] });
  const { size, pad } = SHAPE;
  const d = bounds
    ? ringsPath(
        polygonRings(props.area.boundary),
        fitPlan(bounds, size, size, { top: pad, right: pad, bottom: pad, left: pad }),
      )
    : '';
  return (
    <svg
      className="place__mark place__mark--area"
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      aria-hidden="true"
    >
      <AreaOutline d={d} />
    </svg>
  );
}
