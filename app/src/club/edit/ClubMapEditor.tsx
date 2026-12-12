import { Camera, Map, type CameraRef } from '@maplibre/maplibre-react-native';
import { useRef } from 'react';
import { Text, View } from 'react-native';

import { DetentSheet } from '../../map/components/DetentSheet';
import { FLAT_NORTH_UP, MAP_CHROME_OFF } from '../../map/components/MapLayers';
import { MapStyleThemeProvider, MapSurfaces } from '../../map/mapStyleTheme';
import { initialViewOf } from '../../map/resetCamera';
import { useReduceMotion } from '../../hooks/useReduceMotion';
import { makeUiStyles, spacing, uiText, uiThemes } from '../../theme';
import { Button } from '../../ui';
import { useClub } from '../ClubProvider';
import { adminToolsOpen } from '../entitlement';
import { editCopy } from './copy';
import { EditorChrome, EditorLayersSheet, EditorPill } from './EditorChrome';
import { editorMode, type EditorOpening } from './editorState';
import { EditorGround } from './EditorGround';
import { editorPanel, subjectOf } from './panels/editorPanel';
import { PanelStatus, PanelTools } from './ShapeTools';
import { useEditorActions } from './useEditorActions';
import { useEditorCamera } from './useEditorCamera';
import { useEditorLayers } from './useEditorLayers';
import { useEditorLayout } from './useEditorLayout';
import { useClubPlan, usePlanFollows } from './useEditorPlan';
import { useEditorState } from './useEditorState';
import { useFindLand } from './useFindLand';

export type { EditorOpening } from './editorState';

/**
 * The club map editor (club admins only; docs/DESIGN.md "Map chrome" 7: editing is its own
 * mode). The map runs edge to edge with the club's properties and the stands; the pill names what
 * is being changed with Done and Cancel, and the map's own sheet (DetentSheet, laid out by the
 * shared `sheetLayout`: along the bottom, or on a short window the side sheet) holds the draw bar
 * at its peek and the fields above it. Every editor opens at the peek, so the cross keeps the
 * map. A property (Add property, or a tap on its name or its row): its name and deeded acres a
 * Show more away, and its line: tap the map (or move it and use Add corner) to add corners, drag a
 * corner or use Move corner to the cross to move it, Remove corner, Undo, and a tap on the first
 * corner closes the shape. A stand: Add stand, then tap the map or Put at the cross; drag it to
 * move it; its name and type are a Show more away, and Done raises them if one is missing. A
 * zone: Add zone (or tap a zone's name, or its row in the sheet) draws it with the property
 * line's tools; its name is a Show more away. A saved stand or zone can be deleted after a
 * confirm step, which leads the raised sheet. At rest a hold on a stand picks it up (StandHold,
 * the shared standMove.ts): drag it and let go to move it, with Undo in the peek; let go where it
 * was for its menu in the sheet (Move, Edit, Delete). Move picks it up to drag, tap the map or Put
 * at the cross. The rules, words and tools are the web admin's (@huntclub/shared). Done (and a
 * stand put down) saves on the phone at once and sends when there is signal (edits.ts), so it all
 * works offline, the same on iOS and Android.
 */
export function ClubMapEditor({
  clubId,
  onClose,
  now = Date.now,
  opening,
}: {
  clubId: string;
  onClose: () => void;
  now?: () => number;
  /** What the editor opens on once the plan loads; at rest unless set. */
  opening?: EditorOpening | undefined;
}) {
  const styles = useStyles();
  const reduceMotion = useReduceMotion();
  const club = useClub().clubs.find((c) => c.id === clubId);
  const canEdit = !!club && adminToolsOpen(club, now());
  const [state, dispatch] = useEditorState();
  const { plan, setPlan, reloadPlan } = useClubPlan(clubId);
  const layers = useEditorLayers(clubId);
  const layout = useEditorLayout(state.detent);
  const { basemapPacks, ownPacks } = layers;
  const cameraRef = useRef<CameraRef>(null);
  const camera = useEditorCamera({
    cameraRef,
    plan,
    editing: state.edit !== null,
    layout,
    packs: basemapPacks.length ? basemapPacks : ownPacks,
  });
  const findLand = useFindLand(state, dispatch, plan, camera, cameraRef);
  const actions = useEditorActions({
    clubId,
    clubName: club?.name,
    plan,
    reloadPlan,
    state,
    dispatch,
    camera,
  });
  // Once the plan is here, opens on what `opening` names, through the menu's own steps.
  usePlanFollows({
    clubId,
    canEdit,
    opening,
    setPlan,
    reloadPlan,
    dispatch,
    onLoaded: (on, loaded) => {
      if (on.kind === 'property') {
        const named = loaded.properties.find((p) => p.name === on.name);
        actions.editProperty(named ?? loaded.properties[0], loaded);
      } else if (on.kind === 'stand') actions.addStand();
      else if (on.kind === 'search') dispatch({ type: 'overMap', overMap: 'search' });
      else {
        const zone = loaded.zones.find((a) => a.name === on.name);
        if (zone) actions.editZone(zone);
      }
    },
  });

  if (!canEdit) {
    return (
      <View style={[styles.root, styles.refused, { paddingTop: layout.insets.top + spacing.lg }]}>
        <Text style={styles.body}>{editCopy.adminsOnly}</Text>
        <Button variant="outline" label={editCopy.close} onPress={onClose} />
      </View>
    );
  }

  const mode = editorMode(state, plan?.stands ?? []);
  const { title, panel, body } = editorPanel({
    clubId,
    clubName: club?.name,
    plan,
    state,
    dispatch,
    actions,
    atCross: camera.atCross,
  });
  const { insets, mapTop, sheetMap } = layout;
  const shared = { state, dispatch, layout };
  return (
    <View
      // Its own fill (where a sliding sheet shows it) in the surfaces' theme, as they are.
      style={[styles.root, { backgroundColor: uiThemes[layers.surfaces.theme].colors.card }]}
      testID="club-map-editor"
      onLayout={layout.onLayout}
    >
      {/* Everything on and over the map draws in its style (its words, marks and cross). */}
      <MapStyleThemeProvider value={layers.drawnIn}>
        {plan ? (
          <Map
            testID="map"
            style={styles.map}
            mapStyle={layers.mapStyle}
            {...MAP_CHROME_OFF}
            {...FLAT_NORTH_UP}
            onRegionWillChange={camera.onRegionWillChange}
            onRegionDidChange={camera.onRegionDidChange}
            onPress={actions.onMapPress}
          >
            <Camera
              ref={cameraRef}
              initialViewState={initialViewOf(camera.opensOn, camera.fitPadding())}
            />
            <EditorGround
              {...shared}
              plan={plan}
              actions={actions}
              camera={camera}
              layers={layers}
              subject={subjectOf(state.edit)}
            />
          </Map>
        ) : null}

        {/* Everything floating over the map in its style's surfaces' theme, as on the Map tab. */}
        <MapSurfaces>
          <EditorChrome
            {...shared}
            camera={camera}
            placing={state.edit !== null || mode === 'move'}
            findLand={findLand}
            legend={layers.legend}
          />
          <EditorPill {...shared} title={title} mode={mode} actions={actions} onClose={onClose} />
          <DetentSheet
            testID="edit-sheet"
            surface="editor"
            mapTop={mapTop}
            mapHeight={sheetMap.height}
            mapLeft={insets.left}
            mapWidth={sheetMap.width}
            title={title}
            detent={state.detent}
            onDetent={(detent) => dispatch({ type: 'detent', detent })}
            {...layout.measured}
            reduceMotion={reduceMotion}
            status={<PanelStatus text={panel.status} />}
            statusSpoken={panel.status}
            actions={<PanelTools>{panel.actions}</PanelTools>}
          >
            {body}
          </DetentSheet>
          <EditorLayersSheet
            layers={layers}
            savedMaps={camera.savedMaps}
            visible={state.overMap === 'layers'}
            onClose={() => dispatch({ type: 'overMap', overMap: null })}
          />
        </MapSurfaces>
      </MapStyleThemeProvider>
    </View>
  );
}

const useStyles = makeUiStyles((ui) => ({
  root: { flex: 1, overflow: 'hidden' },
  refused: { padding: spacing.lg, gap: spacing.md },
  map: { flex: 1 },
  body: { ...uiText('body'), color: ui.colors.foreground },
}));
