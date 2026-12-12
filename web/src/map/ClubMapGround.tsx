import { mapPictures, THEME_ATTRIBUTE } from '@huntclub/design';
import { polygonRings, TILT } from '@huntclub/shared';
import { cn } from '@huntclub/ui/lib/utils';
import { ClubMarkers } from './ClubMarkers';
import { Ground } from './Ground';
import { MapFooter } from './MapFooter';
import { ringsBox } from './plan';
import { MAP_SLOTS } from './slots';
import { type ClubMapParts } from './useClubMap';
import { YouDot } from './YouDot';

/**
 * Where MapLibre draws the property lines and the lit-up zone, px (the shoot measures them):
 * flat only.
 */
function measuredLines({ map }: Pick<ClubMapParts, 'map'>) {
  const { projection } = map.camera;
  const { lines } = map.extent;
  const { hotZone } = map.club;
  // The projection, flat; tilted, none.
  const flat = !map.tilt.tilted && projection;
  return {
    'data-line':
      flat && lines.length
        ? ringsBox(
            lines.flatMap((line) => polygonRings(line)),
            flat,
          )
        : undefined,
    'data-hot-zone': flat && hotZone ? ringsBox(polygonRings(hotZone.boundary), flat) : undefined,
  };
}

/** The ground's own handlers: flat, an interactive map takes taps, drags and keys. */
function groundHandlers({ props, map }: ClubMapParts) {
  const { onKeyDown, onPointerDown, onPointerMove, onPointerUp } = map.gestures.ground;
  if (map.tilt.tilted) return {};
  if (props.interactive)
    return { tabIndex: 0, onKeyDown, onPointerDown, onPointerMove, onPointerUp };
  return props.onMapClick ? { onPointerDown, onPointerUp } : {};
}

/**
 * The ground: MapLibre's picture of the style and the club (Ground), and the map the keys and a
 * screen reader reach. Flat, it takes taps, drags, the wheel and the keys.
 */
export function MapGround({ props, map }: ClubMapParts) {
  const { projection } = map.camera;
  const { tilted, threeD } = map.tilt;
  const interactive = props.interactive ?? false;
  // Stands and zone names that open something make the map a group of targets.
  const targets = !!props.onStandSelect || !!props.onZoneSelect;
  return (
    <div
      ref={map.gestures.surface}
      data-slot={MAP_SLOTS.ground}
      className={cn(
        'absolute inset-0 block',
        (interactive || props.onMapClick) &&
          !tilted &&
          // Its focus ring is drawn over everything on the ground (the picture and the
          // marks would cover an outline): 2 px inset, keyboard focus only.
          "cursor-crosshair touch-none outline-none after:pointer-events-none after:absolute after:inset-0 after:z-20 after:content-[''] focus-visible:after:shadow-[inset_0_0_0_2px_var(--color-ring)]",
        interactive && !tilted && 'cursor-grab active:cursor-grabbing',
      )}
      // A map with targets on it (stands, zone names) is a group of them, not a picture.
      role={interactive ? 'application' : targets ? 'group' : 'img'}
      // The club's marks on the ground (stands, names, your dot) in the map style's theme:
      // Night Scout's dark tokens on a daylight page (UI review 2026-12-08), as the app's.
      {...{ [THEME_ATTRIBUTE]: map.drawing.theme }}
      data-zoom={projection?.view.zoom.toFixed(2)}
      data-settled={map.settled}
      {...measuredLines({ map })}
      aria-label={
        interactive && !tilted
          ? `${props.label} Arrow keys move the map; plus and minus zoom in and out.`
          : props.label
      }
      {...groundHandlers({ props, map })}
      onPointerCancel={map.gestures.cancelDrag}
    >
      {projection ? (
        <Ground
          style={map.club.ground.style}
          view={projection.view}
          threeD={threeD}
          motionMs={map.reduceMotion ? 0 : TILT.durationMs}
          onMoved={map.camera.setView}
          onLanded={map.tilt.land}
          onMap={map.setGroundMap}
        />
      ) : null}
    </div>
  );
}

/** The footer line, then the club's marks pinned to the ground and your dot. */
export function MapMarks({ props, map }: ClubMapParts) {
  const { projection } = map.camera;
  const { placing } = map.placed;
  const { groundMap } = map;
  const { you } = map.you;
  return (
    <>
      {projection ? (
        <MapFooter
          credits={map.club.credits}
          tilted={map.tilt.tilted}
          projection={projection}
          width={map.size.width}
          shift={props.footerShift ?? 0}
          height={map.size.height}
        />
      ) : null}
      {/* Rendered beside the ground (not in it), so a press on a stand never pans the map. */}
      <PlacedMarkers props={props} map={map} />
      {you && groundMap && placing ? (
        <YouDot
          map={groundMap}
          fix={you}
          metresPerPx={placing.metresPerPx}
          ring={mapPictures[map.drawing.theme].youRing}
        />
      ) : null}
    </>
  );
}

/** The club's stands and names, pinned to the ground once MapLibre is up (ClubMarkers). */
function PlacedMarkers({ props, map }: ClubMapParts) {
  const { placing, labels, propertyNames } = map.placed;
  const { tilted } = map.tilt;
  if (!placing || !map.groundMap) return null;
  return (
    <ClubMarkers
      map={map.groundMap}
      projection={placing}
      stands={map.extent.stands}
      zones={map.extent.zones}
      labels={labels}
      tilted={tilted}
      onStandSelect={props.onStandSelect}
      onStandHover={props.onStandHover}
      onPick={map.picking.setPicking}
      selectedId={props.selectedStandId ?? null}
      hotId={props.hotStandId ?? null}
      hold={tilted ? undefined : props.standHold}
      box={map.frame}
      pinching={map.gestures.pinching}
      onZoneSelect={props.onZoneSelect}
      onZoneHover={props.onZoneHover}
      properties={propertyNames}
      selectedPropertyId={props.selectedPropertyId ?? null}
      onPropertySelect={props.onPropertySelect}
    />
  );
}
