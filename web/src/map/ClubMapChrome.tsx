import { FIND_YOUR_LAND, placeSearchNear } from '@huntclub/shared';
import { FloatBeside, StandPicker } from './FloatBeside';
import { MapControls } from './MapControls';
import { MapEmptyPlate } from './MapEmptyPlate';
import { GroundTheme } from './MapLayer';
import { MapLegend } from './MapLegend';
import { PlaceSearch } from './PlaceSearch';
import { zoomView } from './plan';
import { MAP_SLOTS } from './slots';
import { type ClubMapParts } from './useClubMap';
import { canLocate } from './useLocate';

/** The stand picker of stands close together that a tap landed on (flat only). */
function MapStandPicker({ props, map }: ClubMapParts) {
  const { projection } = map.camera;
  const { group, tapped, setPicking } = map.picking;
  const { onStandSelect } = props;
  if (!projection || !onStandSelect || !group || !tapped || map.tilt.tilted) return null;
  return (
    <StandPicker
      stands={group.flatMap((id) => map.extent.stands.filter((s) => s.id === id))}
      at={projection.project(tapped.lon, tapped.lat)}
      width={map.size.width}
      height={map.size.height}
      bottom={map.extent.footer}
      onSelect={(stand) => {
        setPicking(null);
        onStandSelect(stand);
      }}
    />
  );
}

/** A stand's menu, floating beside the stand (flat only). */
function MapStandMenu({ props, map }: ClubMapParts) {
  const { projection } = map.camera;
  if (!projection || !props.standMenu || map.tilt.tilted) return null;
  const { id, label, children } = props.standMenu;
  const at = map.extent.stands.find((s) => s.id === id);
  return at ? (
    <FloatBeside
      slot={MAP_SLOTS.standMenu}
      label={label}
      at={projection.project(at.lon, at.lat)}
      width={map.size.width}
      height={map.size.height}
      bottom={map.extent.footer}
    >
      {children}
    </FloatBeside>
  ) : null;
}

/** What floats over the ground: the stand picker, a stand's menu, and the caller's overlay. */
export function MapFloats({ props, map }: ClubMapParts) {
  const { projection } = map.camera;
  const { width, height } = map.size;
  const { insets } = map.extent;
  return (
    <>
      <MapStandPicker props={props} map={map} />
      <MapStandMenu props={props} map={map} />
      {projection && props.overlay ? (
        <GroundTheme.Provider value={map.drawing.theme}>
          {props.overlay({
            projection,
            width,
            height,
            box: map.frame,
            cross: [
              (insets.left + width - insets.right) / 2,
              (insets.top + height - insets.bottom) / 2,
            ],
          })}
        </GroundTheme.Provider>
      ) : null}
    </>
  );
}

/** The map's own controls (MapControls), wired to the map: an interactive map at rest only. */
function ClubMapControls({ props, map }: ClubMapParts) {
  const { projection } = map.camera;
  const { tilt, layers } = map;
  if (!props.interactive || !projection || props.editing) return null;
  return (
    <MapControls
      layers={layers.choices}
      onLayersChange={layers.setChoices}
      pickBasemap={!!props.layers && !!props.onLayersChange}
      savedBasemaps={props.savedBasemaps ?? []}
      pack={map.club.ground.packBasemap}
      theme={map.surfaces.pictures}
      onZoom={(delta) =>
        map.move(zoomView(projection.view, delta, map.size.width, map.size.height))
      }
      onFit={map.extent.bounds ? map.camera.refit : undefined}
      onLocate={map.you.goToYou}
      onSearch={() => {
        map.setLayersOpen(false);
        map.search.openSearch();
      }}
      tilt={tilt.tiltable ? { on: tilt.threeD === 'on', onToggle: tilt.toggle } : undefined}
      packUnreadable={map.club.packUnreadable}
      open={map.layersOpen}
      onOpenChange={map.setLayersOpen}
      onShowLegend={(id) => {
        layers.showLegend(id);
        map.setLayersOpen(false);
      }}
    />
  );
}

/** Find your land and Search for a place (PlaceSearch), while one of them is open. */
function MapPlaceSearch({ props, map }: ClubMapParts) {
  const { searchMode, goToPlace, closeSearch } = map.search;
  const { youFound } = map.you;
  if (!searchMode) return null;
  return (
    <PlaceSearch
      mode={searchMode}
      {...(props.searchAddress ? { geocode: props.searchAddress } : {})}
      near={placeSearchNear(null, map.camera.projection?.view, searchMode)}
      onPick={goToPlace}
      onUseLocation={canLocate() ? youFound.locate : null}
      locating={youFound.locating === 'busy'}
      locationNote={youFound.locating === 'failed' ? FIND_YOUR_LAND.noLocation : null}
      onClose={closeSearch}
    />
  );
}

/** The chrome over the map: its controls, the legends, the empty plate and the place search. */
export function MapChrome({ props, map }: ClubMapParts) {
  const { layers } = map;
  return (
    <>
      <ClubMapControls props={props} map={map} />
      {layers.legends.length ? (
        <MapLegend
          legends={layers.legends}
          picture={map.drawing.picture}
          onToggle={layers.toggleLegend}
          onHide={layers.hideLegend}
        />
      ) : null}
      {/* After the plates, so its heading follows the page's own in the outline. */}
      {map.extent.bounds || !props.empty ? null : <MapEmptyPlate {...props.empty} />}
      <MapPlaceSearch props={props} map={map} />
    </>
  );
}
