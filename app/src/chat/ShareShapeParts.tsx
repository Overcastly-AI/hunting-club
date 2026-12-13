/** The Share on map screen's parts: its sheet panel, its map, and the chrome over the map. */
import { mapChrome } from '@huntclub/design';
import { SharedShapeKind, SHARED_SHAPE_LIMITS, type LatLon } from '@huntclub/mesh';
import { DRAW_SUBJECTS, PUT_AT_CROSS, DEFAULT_LAYER_CHOICES } from '@huntclub/shared';
import { Camera, Map, type CameraRef } from '@maplibre/maplibre-react-native';
import { Crosshair, LocateFixed } from 'lucide-react-native';
import type { ReactNode, RefObject } from 'react';
import { Text } from 'react-native';

import { useClubGround, useClubMapPacks } from '../club/ClubProvider';
import { Cross } from '../club/edit/Cross';
import { CornerHandles } from '../club/edit/EditLayers';
import {
  EditPill,
  ErrorText,
  HowText,
  PILL_BOTTOM,
  Tool,
  type Panel,
} from '../club/edit/ShapeTools';
import { shapePanel } from '../club/edit/shapePanel';
import { DEFAULT_BASEMAP_LAYER } from '../map/basemaps';
import { clubPacksFor, propertyBounds } from '../map/clubGround';
import { FindMeControl } from '../map/components/FindMeControl';
import { FLAT_NORTH_UP, MAP_CHROME_OFF } from '../map/components/MapLayers';
import { SharedShapesLayer } from '../map/components/SharedShapesLayer';
import { YouMarker } from '../map/components/YouMarker';
import { initialViewOf } from '../map/resetCamera';
import { useMapOpening } from '../map/useMapOpening';
import { useMapStyle } from '../map/useMapStyle';
import { makeUiStyles, spacing, uiText } from '../theme';
import { TextField } from '../ui';
import { pointsReadout, shapeCopy } from './shapes';
import type { ShapeDraft } from './useShareShapeDraft';
import type { ShareShapeFrame } from './useShareShapeFrame';

/** The label field and the notes under it, for any shape. */
function ShapeFields({
  draft,
  hasRadio,
  onFocus,
}: {
  draft: ShapeDraft;
  hasRadio: boolean;
  onFocus: () => void;
}) {
  const styles = useShareShapeStyles();
  return (
    <>
      <TextField
        label={shapeCopy.label}
        value={draft.label}
        maxLength={SHARED_SHAPE_LIMITS.labelMaxBytes}
        onFocus={onFocus}
        onChangeText={draft.editLabel}
      />
      <Text style={styles.note}>{shapeCopy.privateNote}</Text>
      {hasRadio ? null : <Text style={styles.note}>{shapeCopy.noRadio}</Text>}
    </>
  );
}

/** The sheet's panel: a pin's tools (Put at cross, Use my location), or the draw bar. */
export function shareShapePanel(
  kind: SharedShapeKind,
  draft: ShapeDraft,
  {
    atCross,
    hasRadio,
    onFocusLabel,
    findMe,
  }: {
    atCross: LatLon | null;
    hasRadio: boolean;
    onFocusLabel: () => void;
    findMe: () => void;
  },
): Panel {
  const fields = <ShapeFields draft={draft} hasRadio={hasRadio} onFocus={onFocusLabel} />;
  const { error } = draft;
  if (!draft.isPin) {
    return shapePanel({
      subject: DRAW_SUBJECTS.area,
      state: draft.draw,
      dispatch: draft.dispatch,
      atCross,
      error,
      fields,
      status: pointsReadout(draft.draw.corners.length),
      how:
        kind === SharedShapeKind.Area
          ? shapeCopy.areaHow
          : { open: shapeCopy.lineHow, closed: shapeCopy.lineHow },
    });
  }
  return pinPanel(draft, fields, atCross, findMe);
}

/** A pin's panel: Put at cross and Use my location, how, the fields and what to fix. */
function pinPanel(
  { pin, error, placePin }: ShapeDraft,
  fields: ReactNode,
  atCross: LatLon | null,
  findMe: () => void,
): Panel {
  return {
    status: shapeCopy.pinStatus(!!pin),
    actions: (
      <>
        <Tool
          icon={Crosshair}
          label={PUT_AT_CROSS}
          disabled={!atCross}
          onPress={() => atCross && placePin(atCross)}
          words
        />
        <Tool icon={LocateFixed} label={shapeCopy.useMyLocation} onPress={findMe} words />
      </>
    ),
    body: (
      <>
        <HowText>{pin ? shapeCopy.pinHow.placed : shapeCopy.pinHow.unplaced}</HowText>
        {fields}
        <ErrorText error={error} />
      </>
    ),
  };
}

/**
 * The map: it opens where every map opens (the shared mapOpening): the club's ground, you, where
 * the phone last was, or its region; never the whole country. Then the shape so far and, for a
 * line or an area, its corners that drag.
 */
export function ShareShapeMap({
  kind,
  draft,
  frame,
  cameraRef,
  you,
  accuracy,
  look: { mapStyle, opening },
}: {
  kind: SharedShapeKind;
  draft: ShapeDraft;
  frame: ShareShapeFrame;
  cameraRef: RefObject<CameraRef | null>;
  you: LatLon | null;
  accuracy: number | null;
  look: ReturnType<typeof useShareShapeOpening>;
}) {
  const styles = useShareShapeStyles();
  return (
    <Map
      testID="map"
      style={styles.map}
      mapStyle={mapStyle}
      {...MAP_CHROME_OFF}
      {...FLAT_NORTH_UP}
      onRegionDidChange={frame.onRegionDidChange}
      onPress={draft.onMapPress}
      onLongPress={draft.onMapPress}
    >
      <Camera ref={cameraRef} initialViewState={initialViewOf(opening, frame.openPadding)} />
      {/* Where Find me found you (UI review 2026-12-08: the map moved with no dot). */}
      {you ? <YouMarker position={you} accuracy={accuracy} /> : null}
      {draft.drawn ? (
        <SharedShapesLayer id="share-draft" shapes={[{ id: 'draft', shape: draft.drawn }]} />
      ) : null}
      {draft.isPin ? null : (
        <CornerHandles
          state={draft.draw}
          frame={frame.frame}
          dispatch={draft.dispatch}
          label={kind === SharedShapeKind.Area ? DRAW_SUBJECTS.area.corners : shapeCopy.linePoints}
        />
      )}
    </Map>
  );
}

/** The basemap with the club's map packs, and where the map opens. */
export function useShareShapeOpening(you: LatLon | null) {
  const clubPacks = clubPacksFor(useClubMapPacks(), DEFAULT_BASEMAP_LAYER);
  const { style: mapStyle } = useMapStyle(DEFAULT_LAYER_CHOICES, clubPacks);
  const ground = useClubGround();
  const opening = useMapOpening({
    ground: propertyBounds({
      properties: ground?.properties,
      zones: ground?.zones,
      packs: clubPacks,
    }),
    you,
  });
  return { mapStyle, opening };
}

/** Over the map: the cross, Find me, and the pill with the title, Cancel and Send. */
export function ShareShapeChrome({
  frame: { cross, mapTop, insets, sheet },
  title,
  locate,
  onFound,
  children,
}: {
  frame: ShareShapeFrame;
  title: string;
  locate: () => Promise<LatLon | null>;
  onFound: (at: LatLon) => void;
  /** The pill's buttons. */
  children: ReactNode;
}) {
  return (
    <>
      <Cross at={cross} />
      <FindMeControl
        locate={locate}
        onFound={onFound}
        style={{
          position: 'absolute',
          top: mapTop + PILL_BOTTOM + spacing.sm,
          right: insets.right + mapChrome.inset,
        }}
      />
      <EditPill
        title={title}
        style={{
          top: mapTop + mapChrome.inset,
          left: insets.left + sheet.pillShift + mapChrome.inset,
          right: insets.right + mapChrome.inset,
        }}
      >
        {children}
      </EditPill>
    </>
  );
}

export const useShareShapeStyles = makeUiStyles((ui) => ({
  root: { flex: 1, backgroundColor: ui.colors.card, overflow: 'hidden' },
  map: { flex: 1 },
  note: { ...uiText('body'), color: ui.colors['muted-foreground'] },
}));
