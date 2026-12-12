import { type PlacedMapLabels } from '@huntclub/design';
import { polygonRings, ringsLabelPoint, propertyOfLabelId, PROPERTY_PICK } from '@huntclub/shared';
import { cn } from '@huntclub/ui/lib/utils';
import { type KeyboardEvent, type MouseEvent } from 'react';
import { type GroundMap } from './engine';
import { haloText } from './classes';
import { type Projection } from './plan';
import { MAP_SLOTS } from './slots';
import { type PlanStand, type PlanZone, type StandHold } from './mapTypes';
import { LABEL_BASELINE, LABEL_LINE, middle } from './mapLabels';
import { useStandHold } from './useStandHold';
import { GroundMarker } from './GroundMarker';
import { HIT, TargetHit, hoverHandlers, mapTarget, type HoverHandlers } from './mapTargets';
import { Stand } from './StandMarker';

/** Padding around a zone name's tap target. */
const PLATE_PAD = 8;

interface ClubMarkersProps {
  map: GroundMap;
  projection: Projection;
  stands: readonly PlanStand[];
  zones: readonly PlanZone[];
  labels: PlacedMapLabels;
  tilted: boolean;
  onStandSelect?: ((stand: PlanStand) => void) | undefined;
  onStandHover?: ((stand: PlanStand | null) => void) | undefined;
  onPick: (id: string) => void;
  selectedId: string | null;
  hotId: string | null;
  hold?: StandHold | undefined;
  /** The map's box on the page, for a carried stand's place under the pointer. */
  box: () => DOMRect | undefined;
  /** Two fingers are pinching the map: nothing is picked up. */
  pinching: () => boolean;
  onZoneSelect?: ((zone: PlanZone) => void) | undefined;
  onZoneHover?: ((zone: PlanZone | null) => void) | undefined;
  /** The properties' names as placed with the zones' (`propertyNamePlaces`). */
  properties: readonly PlanZone[];
  selectedPropertyId: string | null;
  /** Makes each property's name a button that picks it (a tap on the picked one: none). */
  onPropertySelect?: ((propertyId: string | null) => void) | undefined;
}

/**
 * The club's stands and zones' names, each a marker MapLibre pins to its place (engine.ts
 * `addMarker`; on the terrain when tilted), drawn from the shared tokens (Stand, ZoneLabel). The
 * names are those the shared label rule shows (`labels`, placed by `projection`): each zone's
 * moved off or hidden from the stands, each stand's on the side that fits. A stand that opens its
 * details (`onStandSelect`) is a 48 px button: a tap, Enter or Space opens it, and a tap on one
 * close to others (`standGroups`: their 48 px targets overlap) asks which one (`onPick`,
 * StandPicker), so none hides another (Enter, Space and a screen reader's click name the stand,
 * and open it at once; tilted, where no picker floats, a tap opens it too). With `hold` (club
 * admins, flat) a hold picks it up to move it (the shared standMove.ts). A zone that opens for
 * editing (`onZoneSelect`) has its name as a button over a 48 px tall target. The zones'
 * shapes and the property line are layers of the style (clubLayers.ts).
 */
export function ClubMarkers(props: ClubMarkersProps) {
  const { onZoneSelect, onPropertySelect } = props;
  const hold = useStandHold(props);
  return (
    <>
      {props.zones.map((zone) => (
        <PlaceName
          key={`zone-${zone.id}`}
          markers={props}
          place={zone}
          select={
            onZoneSelect && {
              open: () => onZoneSelect(zone),
              spoken: `${zone.name}, zone`,
              hover: hoverHandlers(props.onZoneHover, zone),
            }
          }
        />
      ))}
      {props.properties.map((place) => {
        const id = propertyOfLabelId(place.id)!;
        const picked = id === props.selectedPropertyId;
        return (
          <PlaceName
            key={place.id}
            markers={props}
            place={place}
            select={
              onPropertySelect && {
                open: () => onPropertySelect(picked ? null : id),
                spoken: (picked ? PROPERTY_PICK.picked : PROPERTY_PICK.pick)(place.name),
                pressed: picked,
              }
            }
          />
        );
      })}
      {props.stands.map((stand) => (
        <StandPin key={`stand-${stand.id}`} markers={props} stand={stand} hold={hold} />
      ))}
    </>
  );
}

/** What a place's name does as a button: open it, its spoken name, pressed, and hover. */
interface NameSelect {
  open: () => void;
  spoken: string;
  pressed?: boolean;
  hover?: HoverHandlers;
}

/** A place's name on the map: a picture, or with `select` a button over a 48 px tall target. */
function PlaceName(props: {
  markers: ClubMarkersProps;
  place: PlanZone;
  select?: NameSelect | undefined;
}) {
  const { map, labels, projection } = props.markers;
  const { place, select } = props;
  const at = ringsLabelPoint(polygonRings(place.boundary));
  const label = labels.zones.get(place.id);
  if (!at || !label) return null;
  // The name's place (moved off a stand) from the place's own point, in px.
  const [x, y] = projection.project(...at);
  const [cx, cy] = middle(label.rect);
  const name = <ZoneLabel x={select ? 0 : cx - x} y={select ? 0 : cy - y} rows={label.rows} />;
  if (!select)
    return (
      <GroundMarker map={map} at={at} hidden>
        {name}
      </GroundMarker>
    );
  return (
    <GroundMarker map={map} at={at}>
      <g
        data-slot={MAP_SLOTS.zoneButton}
        transform={`translate(${(cx - x).toFixed(1)} ${(cy - y).toFixed(1)})`}
        className={mapTarget}
        role="button"
        // Out of the Tab order, as stands are (ClubMarkers): a name may sit far off the map;
        // the keyboard reaches each place through the Stands and zones list beside it.
        tabIndex={-1}
        aria-label={select.spoken}
        {...(select.pressed === undefined ? {} : { 'aria-pressed': select.pressed })}
        onClick={select.open}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          select.open();
        }}
        {...(select.hover ?? {})}
      >
        <TargetHit wide={Math.max(HIT, label.rect.width + 2 * PLATE_PAD)} />
        {name}
      </g>
    </GroundMarker>
  );
}

/** A stand pinned to its place: a picture, or with onStandSelect a button (and a hold). */
function StandPin(props: {
  markers: ClubMarkersProps;
  stand: PlanStand;
  hold: ReturnType<typeof useStandHold>;
}) {
  const { markers, stand, hold } = props;
  const { map, labels, onStandSelect } = markers;
  const at: [number, number] = [stand.lon, stand.lat];
  const label = labels.stands.get(stand.id);
  const hot = stand.id === markers.hotId;
  if (!onStandSelect)
    return (
      <GroundMarker map={map} at={at} hidden>
        <Stand stand={stand} at={[0, 0]} label={label} hot={hot} />
      </GroundMarker>
    );
  const open = () => onStandSelect(stand);
  return (
    <GroundMarker map={map} at={at}>
      <Stand
        stand={stand}
        at={[0, 0]}
        label={label}
        hot={hot}
        lifted={markers.hold?.liftedId === stand.id}
        button={{
          // A pointer's click has a count (`detail`); a key's or a screen reader's has none.
          onClick: (e: MouseEvent) => {
            if (hold.tookClick()) return;
            if (!markers.tilted && labels.groups.has(stand.id) && e.detail > 0)
              markers.onPick(stand.id);
            else open();
          },
          onKeyDown: (e: KeyboardEvent) => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault(); // Space would scroll the page
            open();
          },
          selected: stand.id === markers.selectedId,
          ...hoverHandlers(markers.onStandHover, stand),
          ...(markers.hold ? hold.on(stand, markers.hold) : {}),
        }}
      />
    </GroundMarker>
  );
}

/** A zone's name over the ground: 13/500, letter-spaced, on the map's halo, centred on (x, y). */
function ZoneLabel(props: { x: number; y: number; rows: readonly string[] }) {
  // Its rows centred on (x, y), a line apart (a long property name takes two, never cut short).
  const top = props.y + LABEL_BASELINE - ((props.rows.length - 1) * LABEL_LINE) / 2;
  return (
    <text
      data-slot={MAP_SLOTS.zoneLabel}
      className={cn(haloText, 'pointer-events-none text-zone-label')}
      x={props.x.toFixed(1)}
      y={top.toFixed(1)}
      textAnchor="middle"
    >
      {props.rows.map((row, i) => (
        <tspan key={i} x={props.x.toFixed(1)} dy={i ? LABEL_LINE : 0}>
          {/* The space between rows keeps the words apart in its text, which must read as its
              button's name (a missing one fails axe's label-content-name-mismatch). */}
          {i < props.rows.length - 1 ? `${row} ` : row}
        </tspan>
      ))}
    </text>
  );
}
