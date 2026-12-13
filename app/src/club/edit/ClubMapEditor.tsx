import { Camera, Map } from '@maplibre/maplibre-react-native';
import { Text, View } from 'react-native';

import { DetentSheet } from '../../map/components/DetentSheet';
import { FLAT_NORTH_UP, MAP_CHROME_OFF } from '../../map/components/MapLayers';
import { MapStyleThemeProvider, MapSurfaces } from '../../map/mapStyleTheme';
import { initialViewOf } from '../../map/resetCamera';
import { makeUiStyles, spacing, uiText, uiThemes } from '../../theme';
import { Button } from '../../ui';
import { editCopy } from './copy';
import { EditorChrome, EditorLayersSheet, EditorPill } from './EditorChrome';
import { editorMode, type EditorOpening } from './editorState';
import { EditorGround } from './EditorGround';
import { editorPanel, subjectOf } from './panels/editorPanel';
import { PanelStatus, PanelTools } from './ShapeTools';
import { type ClubMapEditorModel, useClubMapEditor } from './useClubMapEditor';

export type { EditorOpening } from './editorState';

interface ClubMapEditorProps {
  clubId: string;
  onClose: () => void;
  now?: () => number;
  /** What the editor opens on once the plan loads; at rest unless set. */
  opening?: EditorOpening | undefined;
}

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
export function ClubMapEditor({ clubId, onClose, now = Date.now, opening }: ClubMapEditorProps) {
  const styles = useStyles();
  const editor = useClubMapEditor({ clubId, now, opening });
  const { state, dispatch, plan, layers, layout } = editor;

  if (!editor.canEdit) {
    return (
      <View style={[styles.root, styles.refused, { paddingTop: layout.insets.top + spacing.lg }]}>
        <Text style={styles.body}>{editCopy.adminsOnly}</Text>
        <Button variant="outline" label={editCopy.close} onPress={onClose} />
      </View>
    );
  }

  const { title, panel, body } = editorPanel({
    clubId,
    clubName: editor.clubName,
    plan,
    state,
    dispatch,
    actions: editor.actions,
    atCross: editor.camera.atCross,
  });
  return (
    <View
      // Its own fill (where a sliding sheet shows it) in the surfaces' theme, as they are.
      style={[styles.root, { backgroundColor: uiThemes[layers.surfaces.theme].colors.card }]}
      testID="club-map-editor"
      onLayout={layout.onLayout}
    >
      {/* Everything on and over the map draws in its style (its words, marks and cross). */}
      <MapStyleThemeProvider value={layers.drawnIn}>
        <EditorMap editor={editor} />

        {/* Everything floating over the map in its style's surfaces' theme, as on the Map tab. */}
        <EditorSurfaces editor={editor} title={title} panel={panel} onClose={onClose}>
          {body}
        </EditorSurfaces>
      </MapStyleThemeProvider>
    </View>
  );
}

type Panel = ReturnType<typeof editorPanel>['panel'];

/** Everything floating over the map in its style's surfaces' theme, as on the Map tab. */
function EditorSurfaces({
  editor,
  title,
  panel,
  onClose,
  children,
}: {
  editor: ClubMapEditorModel;
  title: string;
  panel: Panel;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const { state, dispatch, layout, camera, layers, actions } = editor;
  const shared = { state, dispatch, layout };
  const mode = editorMode(state, editor.plan?.stands ?? []);
  return (
    <MapSurfaces>
      <EditorChrome
        {...shared}
        camera={camera}
        placing={state.edit !== null || mode === 'move'}
        findLand={editor.findLand}
        legend={layers.legend}
      />
      <EditorPill {...shared} title={title} mode={mode} actions={actions} onClose={onClose} />
      <EditorSheet editor={editor} title={title} panel={panel}>
        {children}
      </EditorSheet>
      <EditorLayersSheet
        layers={layers}
        savedMaps={camera.savedMaps}
        visible={state.overMap === 'layers'}
        onClose={() => dispatch({ type: 'overMap', overMap: null })}
      />
    </MapSurfaces>
  );
}

/** The map edge to edge, once the plan is here, with the club's ground drawn on it. */
function EditorMap({ editor }: { editor: ClubMapEditorModel }) {
  const styles = useStyles();
  const { plan, layers, camera, actions, state, dispatch, layout, cameraRef } = editor;
  if (!plan) return null;
  return (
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
        state={state}
        dispatch={dispatch}
        layout={layout}
        plan={plan}
        actions={actions}
        camera={camera}
        layers={layers}
        subject={subjectOf(state.edit)}
      />
    </Map>
  );
}

/** The map's own sheet: the draw bar at its peek, the fields above it. */
function EditorSheet({
  editor,
  title,
  panel,
  children,
}: {
  editor: ClubMapEditorModel;
  title: string;
  panel: Panel;
  children: React.ReactNode;
}) {
  const { state, dispatch, layout } = editor;
  const { insets, mapTop, sheetMap } = layout;
  return (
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
      reduceMotion={editor.reduceMotion}
      status={<PanelStatus text={panel.status} />}
      statusSpoken={panel.status}
      actions={<PanelTools>{panel.actions}</PanelTools>}
    >
      {children}
    </DetentSheet>
  );
}
const useStyles = makeUiStyles((ui) => ({
  root: { flex: 1, overflow: 'hidden' },
  refused: { padding: spacing.lg, gap: spacing.md },
  map: { flex: 1 },
  body: { ...uiText('body'), color: ui.colors.foreground },
}));
