import { mapChrome } from '@huntclub/design';
import { CLUB_MAP_LAYER_CHOICES, EDIT_PILL, placeSearchNear } from '@huntclub/shared';
import { View } from 'react-native';

import { FindMeControl } from '../../map/components/FindMeControl';
import { LayersSheet } from '../../map/components/LayersSheet';
import { GROUP_WIDTH, MapControls } from '../../map/components/MapControls';
import { MapLegend } from '../../map/components/MapLegend';
import { PlaceSearchPlate } from '../../map/components/PlaceSearchPlate';
import { makeUiStyles } from '../../theme';
import { editCopy } from './copy';
import { Cross } from './Cross';
import type { EditorMode, EditorState } from './editorState';
import { EditPill, PillButton } from './ShapeTools';
import type { EditorActions } from './useEditorActions';
import type { EditorCamera } from './useEditorCamera';
import type { EditorLayers } from './useEditorLayers';
import type { EditorLayout } from './useEditorLayout';
import type { EditorDispatch } from './useEditorState';
import type { FindLand } from './useFindLand';

/**
 * The picker's rows the editor leaves out: it always draws the club's stands and zones (they are
 * what it edits), and it shows no hunters or wind.
 */
const EDITOR_HIDDEN_LAYERS = ['stands', 'areas', 'hunters', 'scent'] as const;

/** The editor starts no downloads: nothing is in progress. */
const NO_PROGRESS: Record<string, number> = {};

type Props = {
  state: EditorState;
  dispatch: EditorDispatch;
  layout: EditorLayout;
  camera: EditorCamera;
  /** Editing, or a stand moved by its menu's Move: the cross shows and the rest-only chrome hides. */
  placing: boolean;
};

/**
 * What floats over the editor's map in its style's surfaces' theme, as on the Map tab: the cross
 * while placing; at rest Layers, Find me (the reset) and Search for a place under the pill.
 * Editing hides them, as on the web, but keeps Find me: drawing near you starts there.
 */
export function EditorChrome({
  state,
  dispatch,
  layout,
  camera,
  placing,
  findLand,
  legend,
}: Props & { findLand: FindLand; legend: EditorLayers['legend'] }) {
  const styles = useStyles();
  const { insets, chromeTop } = layout;
  const stackAt = [styles.stack, { top: chromeTop, right: insets.right + mapChrome.inset }];
  const peekFooter = layout.peekLayout.footer;
  return (
    <>
      {placing ? <Cross at={layout.cross} /> : null}
      {placing ? (
        <FindMeControl locate={camera.locate} onFound={camera.findMeFound} style={stackAt} />
      ) : (
        <View testID="map-chrome-stack" pointerEvents="box-none" style={stackAt}>
          <MapControls
            onLayers={() => dispatch({ type: 'overMap', overMap: 'layers' })}
            onReset={() => void camera.resetMap()}
            onFitProperty={camera.fitGround}
            onSearch={() => dispatch({ type: 'overMap', overMap: 'search' })}
          />
        </View>
      )}
      {findLand.searching ? (
        <EditorSearch findLand={findLand} camera={camera} layout={layout} overMap={state.overMap} />
      ) : null}
      {/* The legend chips sit above the sheet's peek (or beside a side sheet), as on the Map tab. */}
      {legend.legends.length && !placing ? (
        <View
          testID="map-chrome-legend"
          pointerEvents="box-none"
          style={[
            styles.legend,
            {
              left: insets.left + mapChrome.inset + peekFooter.shift,
              bottom: insets.bottom + peekFooter.lift + mapChrome.inset,
            },
          ]}
        >
          <MapLegend {...legend} />
        </View>
      ) : null}
    </>
  );
}

type EditorPillProps = Omit<Props, 'camera' | 'placing'> & {
  title: string;
  mode: EditorMode;
  actions: EditorActions;
  onClose: () => void;
};

/**
 * Search for a place under the pill (left of the icon group): Search, or Find your land when the
 * club map has nowhere to open.
 */
function EditorSearch({
  findLand,
  camera,
  layout: { insets, chromeTop, sheet },
  overMap,
}: {
  findLand: FindLand;
  camera: EditorCamera;
  layout: EditorLayout;
  overMap: EditorState['overMap'];
}) {
  const searchMode = overMap === 'search' ? 'search' : 'findLand';
  return (
    <PlaceSearchPlate
      mode={searchMode}
      near={placeSearchNear(camera.you, camera.view?.center, searchMode)}
      onPick={findLand.goToPlace}
      onUseLocation={() => void findLand.goToYou()}
      locating={findLand.locating}
      locationNote={findLand.locationNote}
      onClose={findLand.closeSearch}
      style={{
        top: chromeTop,
        left: insets.left + sheet.pillShift + mapChrome.inset,
        right: insets.right + 2 * mapChrome.inset + GROUP_WIDTH,
      }}
    />
  );
}

/**
 * The pill: what is being changed, with Cancel and Done while editing (Cancel while a stand is
 * moved by Move, Close on its menu and at rest). Beside a side sheet that reaches it, as the Map
 * tab's pill (sheetLayout).
 */
export function EditorPill({
  title,
  state,
  dispatch,
  layout,
  actions,
  onClose,
  mode,
}: EditorPillProps) {
  const { insets, mapTop, sheet } = layout;
  const { busy } = actions;
  return (
    <EditPill
      title={title}
      style={{
        top: mapTop + mapChrome.inset,
        left: insets.left + sheet.pillShift + mapChrome.inset,
        right: insets.right + mapChrome.inset,
      }}
    >
      {mode === 'move' ? (
        <PillButton
          label={EDIT_PILL.cancel}
          onPress={() => dispatch({ type: 'cancelLift' })}
          disabled={busy}
        />
      ) : mode === 'menu' ? (
        <PillButton label={editCopy.close} onPress={() => dispatch({ type: 'closeMenu' })} />
      ) : state.edit ? (
        <>
          <PillButton
            label={EDIT_PILL.cancel}
            onPress={() => actions.begin(null)}
            disabled={busy}
          />
          <PillButton
            label={busy ? EDIT_PILL.saving : EDIT_PILL.done}
            onPress={actions.done}
            disabled={busy}
            primary
          />
        </>
      ) : (
        <PillButton label={editCopy.close} onPress={onClose} />
      )}
    </EditPill>
  );
}

/** Layers over the editor's map: the shared picker, with the club map's own defaults. */
export function EditorLayersSheet({
  layers,
  savedMaps,
  visible,
  onClose,
}: {
  layers: EditorLayers;
  savedMaps: EditorCamera['savedMaps'];
  visible: boolean;
  onClose: () => void;
}) {
  return (
    <LayersSheet
      visible={visible}
      choices={layers.choices}
      onChoicesChange={layers.setChoices}
      defaults={CLUB_MAP_LAYER_CHOICES}
      onShowLegend={(id) => {
        layers.showLegend(id);
        onClose();
      }}
      hidden={EDITOR_HIDDEN_LAYERS}
      packs={savedMaps}
      clubPacks={layers.basemapPacks}
      progress={NO_PROGRESS}
      onClose={onClose}
    />
  );
}

const useStyles = makeUiStyles(() => ({
  stack: { position: 'absolute' },
  legend: { position: 'absolute' },
}));
