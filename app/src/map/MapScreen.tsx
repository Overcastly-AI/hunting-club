import { type SheetDetent } from '@huntclub/design';
import { clockReadout, type LayerChoices } from '@huntclub/shared';
import { Camera, Map, type CameraRef, type MapRef } from '@maplibre/maplibre-react-native';
import { useRef, type RefObject } from 'react';
import { View } from 'react-native';

import { usePublishTabBarMapSurface } from '../navigation/tabBarTheme';
import { makeUiStyles, uiThemes } from '../theme';
import { MapFooterSlot } from './components/MapFooterSlot';
import { MAP_CHROME_OFF } from './components/MapLayers';
import { MapScreenGround } from './components/MapScreenGround';
import { MapScreenBottomSheet, MapScreenPanels } from './components/MapScreenSheets';
import { MapSideChrome } from './components/MapSideChrome';
import { MapTopPlates } from './components/MapTopPlates';
import { type MapDataSource } from './dataSource';
import { MapStyleThemeProvider, MapSurfaces } from './mapStyleTheme';
import { initialViewOf } from './resetCamera';
import type { Bounds } from './tiles';
import { useMapScreen } from './useMapScreen';
import { type RequestedPanel } from './useMapScreenSheets';

export type { RequestedPanel } from './useMapScreenSheets';

export type MapScreenProps = {
  /** Hunters, open stands and mesh status; defaults to the app store the radio will feed. */
  dataSource?: MapDataSource;
  /**
   * Where the map opens. Unset, it opens where every map opens (the shared mapOpening, you
   * first): on you once the phone has a fix (location already allowed: it never asks), else the
   * club's property fitted to the open map beside or above the sheet (as Fit property does),
   * else where the phone last was, else the zone saved last, else the region of the phone's time
   * zone. Never the whole country.
   */
  initialView?: { center: [number, number]; zoom: number };
  /** Opens a panel (Layers, its saved maps, Ask for a Hand, Log a harvest) or closes any, when it changes (the dev-only screenshot mode). */
  panel?: RequestedPanel | null;
  /** Moves the sheet to a detent when it changes (the dev-only screenshot mode). */
  detent?: SheetDetent;
  /** Sets the basemap and overlays when it changes (the dev-only screenshot mode). */
  layers?: LayerChoices;
  /**
   * When it changes (the dev-only screenshot mode): fits the map to these bounds in the open map,
   * beside or above the sheet at its detent, as Fit property does; null moves it back to where
   * the map opens.
   */
  frame?: Bounds | null;
};

/**
 * The Map tab, map first (docs/design/redesign-spec.md 6.8): the map edge to edge under one top
 * pill, a right-edge icon group of Layers and Reset the map with the compass under it, one footer
 * line and one bottom sheet with detents. Moving the map fades the pill, group and footer; the
 * compass and the sheet's peek never hide.
 * Everything here works offline and the same on iOS and Android.
 */
export function MapScreen(props: MapScreenProps) {
  const styles = useStyles();
  const mapRef = useRef<MapRef>(null);
  const cameraRef = useRef<CameraRef>(null);
  const m = useMapScreen(props, { mapRef, cameraRef });
  // The tab bar under the map in the same theme (Red light's reds, not a light strip).
  usePublishTabBarMapSurface(m.surfaces.theme);

  return (
    <View
      style={[styles.root, { backgroundColor: uiThemes[m.surfaces.theme].colors.card }]}
      onLayout={m.layout.onLayout}
      testID="map-screen"
    >
      {/* Everything on and over the map draws in its style (Night Scout, Red light), not the
          app's theme: its words and halos, the club's marks and the footer line. */}
      <MapStyleThemeProvider value={m.drawnIn}>
        <ScreenMap m={m} mapRef={mapRef} cameraRef={cameraRef} initialView={props.initialView} />

        {/* Everything floating over the map in its style's surfaces' theme: Red light's reds and
            Night Scout's dark whatever the app's (UI Director, 2026-12-11). */}
        <MapSurfaces>
          <ScreenChrome m={m} />
          <ScreenSheets m={m} />
        </MapSurfaces>
      </MapStyleThemeProvider>
    </View>
  );
}

type MapScreenModel = ReturnType<typeof useMapScreen>;

/** The map edge to edge, with everything drawn on it. */
function ScreenMap({
  m,
  mapRef,
  cameraRef,
  initialView,
}: {
  m: MapScreenModel;
  mapRef: RefObject<MapRef | null>;
  cameraRef: RefObject<CameraRef | null>;
  initialView: MapScreenProps['initialView'];
}) {
  const styles = useStyles();
  const { data, now, camera, ground, selection } = m;
  return (
    <Map
      ref={mapRef}
      testID="map"
      style={styles.map}
      mapStyle={m.mapStyle}
      {...MAP_CHROME_OFF}
      onRegionWillChange={camera.onRegionWillChange}
      onRegionIsChanging={camera.onRegionIsChanging}
      onRegionDidChange={camera.onRegionDidChange}
      onPress={m.onMapPress}
    >
      <Camera
        ref={cameraRef}
        initialViewState={initialView ?? initialViewOf(camera.opensOn, camera.fitPadding())}
      />
      <MapScreenGround
        {...ground}
        {...selection}
        choices={m.layers.choices}
        onLight={m.onLight}
        {...m.placed}
        data={data}
        alerts={m.alerts}
        now={now}
        overlayShapes={m.shapes.overlayShapes}
        you={m.you}
        accuracy={m.accuracy}
        readout={m.readout}
      />
    </Map>
  );
}

/** The pill, the right-edge icon group and compass, and the footer line: they fade as the map moves. */
function ScreenChrome({ m }: { m: MapScreenModel }) {
  const { layout, layers, sheets, camera, fade } = m;
  const { setPanel } = sheets;
  return (
    <>
      <MapTopPlates
        fade={fade}
        layout={layout}
        cardOpen={sheets.cardOpen}
        pill={pillOf(m)}
        setCardOpen={sheets.setCardOpen}
        onHeardHelp={() => setPanel('heardHelp')}
        overlay={m.shapes.overlay}
      />
      <MapSideChrome
        fade={fade}
        layout={layout}
        controls={{
          onLayers: () => setPanel('layers'),
          onReset: () => void camera.resetMap(),
          onFitProperty: m.fitOffered
            ? () => {
                camera.fitCamera();
                setPanel(null);
              }
            : undefined,
        }}
        compass={{
          bearing: camera.view.bearing,
          live: camera.liveBearing,
          onPress: camera.northUp,
        }}
      />
      <MapFooterSlot
        fade={fade}
        layout={layout}
        view={camera.view}
        choices={layers.choices}
        legend={layers.legend}
        notSaved={m.notSaved}
        onDownload={() => void sheets.openDownload(null)}
      />
    </>
  );
}

/** What the top pill says: the group, signal, the next sun time, the weather and any warning. */
function pillOf(m: MapScreenModel) {
  return {
    groupLabel: m.groupLabel,
    mesh: m.data.mesh,
    now: m.now,
    next: m.next,
    readout: m.readout,
    weatherUpdated: m.weatherUpdated,
    warnings: m.warnings,
    overdueAt: m.overdueAt === undefined ? null : clockReadout(m.overdueAt),
  };
}

/** The bottom sheet and the panels over the map. */
function ScreenSheets({ m }: { m: MapScreenModel }) {
  const { data, now, layout, layers, sheets, camera, ground, selection } = m;
  const { setPanel } = sheets;
  return (
    <>
      <MapScreenBottomSheet
        {...sheets}
        checkIn={m.checkIn}
        layout={layout}
        title={m.groupLabel}
        reduceMotion={m.reduceMotion}
        nearestStand={ground.nearestStand}
        groundProperties={ground.groundProperties}
        data={data}
        onShowStand={camera.showStand}
        onShowHunter={camera.showHunter}
        now={now}
      />
      <MapScreenPanels
        {...sheets}
        {...selection}
        openStands={data.openStands}
        choices={layers.choices}
        onChoicesChange={layers.setChoices}
        onShowLegend={(id) => {
          layers.showLegend(id);
          setPanel(null);
        }}
        hasZones={!!ground.groundZones?.length}
        mapPacks={m.mapPacks}
        clubPacks={ground.allClubPacks}
        onDownload={() => void sheets.openDownload('layers')}
        radio={m.checkIn.radio}
        me={m.you ?? undefined}
        onShowOnMap={camera.showPosition}
      />
    </>
  );
}

const useStyles = makeUiStyles(() => ({
  // Clips the sheet where it slides below the tab bar's edge.
  root: { flex: 1, overflow: 'hidden' },
  map: { flex: 1 },
}));
