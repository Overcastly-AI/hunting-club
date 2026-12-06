import { isShortWindow, mapChrome, sheetLayout, type SheetDetent } from '@huntclub/design';
import {
  SHARED_SHAPE_LIMITS,
  SharedShapeKind,
  sharedShapeMaxPoints,
  sharedShapeProblem,
  type LatLon,
  type SharedShapeData,
} from '@huntclub/mesh';
import {
  DRAW_SUBJECTS,
  drawReducer,
  PUT_AT_CROSS,
  startDrawing,
  type DrawAction,
  type DrawState,
} from '@huntclub/shared';
import {
  Camera,
  Map,
  type CameraRef,
  type ViewStateChangeEvent,
} from '@maplibre/maplibre-react-native';
import { Crosshair, LocateFixed } from 'lucide-react-native';
import { useContext, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import {
  Text,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useClubMapPacks } from '../club/ClubProvider';
import { Cross } from '../club/edit/Cross';
import { CornerHandles } from '../club/edit/EditLayers';
import {
  EditPill,
  ErrorText,
  HowText,
  openMapCross,
  PanelStatus,
  PanelTools,
  PillButton,
  shapePanel,
  Tool,
  type Panel,
} from '../club/edit/ShapeTools';
import type { MapFrame } from '../club/edit/useMapDrag';
import { useReduceMotion } from '../hooks/useReduceMotion';
import { basemapStyle, CONTINENTAL_US_VIEW, DEFAULT_BASEMAP_LAYER } from '../map/basemaps';
import { clubPackFor } from '../map/clubGround';
import { DetentSheet } from '../map/components/DetentSheet';
import { FLAT_NORTH_UP, MAP_CHROME_OFF } from '../map/components/MapLayers';
import { SharedShapesLayer } from '../map/components/SharedShapesLayer';
import { CENTER_ON_ME_ZOOM, cameraViewOf, groundPoint, type CameraView } from '../map/geo';
import { useYourLocation } from '../map/useYourLocation';
import { makeUiStyles, uiText, useMapPicture } from '../theme';
import { TextField } from '../ui';
import { ChatRadioContext, ChatSendError, nameOf, sendShape } from './ChatRadio';
import { chatStore } from './chatStore';
import { directConversation } from './model';
import { pointsReadout, SHAPE_PROBLEMS, shapeCopy } from './shapes';

const toLatLon = ([lon, lat]: [number, number]): LatLon => ({ lat, lon });

/**
 * Drops a pin, or draws a line or an area, for one hunter in a direct message (docs/SPEC.md
 * "Shapes in direct messages"). The club map editor's drawing mode, reused: the pill with
 * Cancel and Send, the cross, the sheet's draw bar (Add corner, Move corner to the cross, Undo,
 * Remove corner, Close shape) and corners that drag. A line or an area takes as many points as
 * one radio message carries (SHARED_SHAPE_LIMITS), shown as "3 of 35 points"; past that the map
 * takes no more. The shape is drawn in the shared-shape colour, never as a club area, and Send
 * puts it in the conversation (queued by the radio like a direct text). Offline, no account, and
 * the same on iOS and Android.
 */
export function ShareShapeScreen({
  peer,
  kind,
  here,
  onClose,
  now = Date.now,
}: {
  peer: number;
  kind: SharedShapeKind;
  /** Put the pin where the phone is as the screen opens ("Pin where I am"). */
  here?: boolean;
  onClose: () => void;
  now?: () => number;
}) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const reduceMotion = useReduceMotion();
  const radio = useContext(ChatRadioContext);
  const { locate } = useYourLocation();
  const cameraRef = useRef<CameraRef>(null);
  const name = radio ? nameOf(radio, peer) : `!${peer.toString(16)}`;
  const isPin = kind === SharedShapeKind.Pin;

  const [draw, setDraw] = useState<DrawState>(() =>
    startDrawing(undefined, {
      maxPoints: sharedShapeMaxPoints(kind),
      open: kind === SharedShapeKind.Line,
    }),
  );
  const [pin, setPin] = useState<LatLon | null>(null);
  const [label, setLabel] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [detent, setDetent] = useState<SheetDetent>('peek');
  const [view, setView] = useState<CameraView | null>(null);
  const [size, setSize] = useState({ width: window.width, height: window.height });

  const clubPack = clubPackFor(useClubMapPacks(), DEFAULT_BASEMAP_LAYER);
  const picture = useMapPicture();
  const mapStyle = useMemo(
    () => basemapStyle(DEFAULT_BASEMAP_LAYER, clubPack, picture),
    [clubPack, picture],
  );
  const frame: MapFrame | null = view ? { view, size } : null;
  const short = isShortWindow(window.width, window.height);
  const mapTop = insets.top;
  const sheetMap = {
    width: Math.max(0, size.width - insets.left - insets.right),
    height: Math.max(0, size.height - mapTop - insets.bottom),
  };
  const sheet = sheetLayout(sheetMap, detent, 'editor', short);
  const cross = openMapCross(sheetMap, sheet, { top: mapTop, left: insets.left });
  const atCross = frame ? groundPoint(cross, frame.view, frame.size) : null;

  // Opens on where the phone is (and for "Pin where I am" puts the pin there), else the US.
  const goTo = (at: LatLon) =>
    cameraRef.current?.flyTo({ center: [at.lon, at.lat], zoom: CENTER_ON_ME_ZOOM });
  const located = (at: LatLon | null, placePin: boolean) => {
    if (at) goTo(at);
    if (!placePin) return;
    if (at) setPin(at);
    else setError(shapeCopy.noLocation);
  };
  const findMe = () => void locate().then((at) => located(at, true));
  const firstFix = useEffectEvent((at: LatLon | null) => located(at, isPin && !!here));
  useEffect(() => {
    void locate().then(firstFix);
  }, [locate]);

  const dispatch = (action: DrawAction) => {
    setError(null);
    setDraw((d) => drawReducer(d, action));
  };
  const placePin = (at: LatLon) => {
    setError(null);
    setPin(at);
  };
  const onMapPress = (event: NativeSyntheticEvent<{ lngLat: [number, number] }>) => {
    const at = toLatLon(event.nativeEvent.lngLat);
    if (isPin) placePin(at);
    else
      dispatch(
        draw.closed ? { type: 'select', index: null } : { type: 'add', at: [at.lon, at.lat] },
      );
  };
  const onRegionDidChange = (event: NativeSyntheticEvent<ViewStateChangeEvent>) =>
    setView(cameraViewOf(event.nativeEvent));

  const points = isPin ? (pin ? [pin] : []) : draw.corners.map(toLatLon);
  // What is on the map so far, in the shared-shape colour: an open area is drawn as its line.
  const drawn: SharedShapeData | null = isPin
    ? pin && { shape: SharedShapeKind.Pin, points }
    : points.length > 1
      ? {
          shape:
            kind === SharedShapeKind.Area && draw.closed
              ? SharedShapeKind.Area
              : SharedShapeKind.Line,
          points,
        }
      : null;

  const fail = (message: string) => {
    setError(message);
    setDetent((d) => (d === 'peek' ? 'half' : d));
  };
  const send = () => {
    if (!radio) return fail(shapeCopy.noRadio);
    if (isPin && !pin) return fail(shapeCopy.pinFirst);
    if (kind === SharedShapeKind.Area && !draw.closed) return fail(shapeCopy.closeFirst);
    const trimmed = label.trim();
    const shape: SharedShapeData = { shape: kind, points, ...(trimmed ? { label: trimmed } : {}) };
    const problem = sharedShapeProblem(shape);
    if (problem) return fail(SHAPE_PROBLEMS[problem]);
    try {
      sendShape(radio, chatStore, directConversation(peer), shape, now);
      onClose();
    } catch (e) {
      fail(e instanceof ChatSendError ? e.message : 'Your radio didn’t take it. Try again.');
    }
  };

  const fields = (
    <>
      <TextField
        label={shapeCopy.label}
        value={label}
        maxLength={SHARED_SHAPE_LIMITS.labelMaxBytes}
        onFocus={() => setDetent('full')}
        onChangeText={(text) => {
          setError(null);
          setLabel(text);
        }}
      />
      <Text style={styles.note}>{shapeCopy.privateNote}</Text>
      {radio ? null : <Text style={styles.note}>{shapeCopy.noRadio}</Text>}
    </>
  );
  const panel: Panel = isPin
    ? {
        status: shapeCopy.pinStatus(!!pin),
        actions: (
          <>
            <Tool
              icon={Crosshair}
              label={PUT_AT_CROSS}
              disabled={!atCross}
              onPress={() => atCross && placePin(atCross)}
            />
            <Tool icon={LocateFixed} label={shapeCopy.useMyLocation} onPress={findMe} />
          </>
        ),
        body: (
          <>
            <HowText>{pin ? shapeCopy.pinHow.placed : shapeCopy.pinHow.unplaced}</HowText>
            {fields}
            <ErrorText error={error} />
          </>
        ),
      }
    : shapePanel({
        subject: DRAW_SUBJECTS.area,
        state: draw,
        dispatch,
        atCross,
        error,
        fields,
        status: pointsReadout(draw.corners.length),
        how:
          kind === SharedShapeKind.Area
            ? shapeCopy.areaHow
            : { open: shapeCopy.lineHow, closed: shapeCopy.lineHow },
      });
  const title = shapeCopy.title(kind, name);

  return (
    <View
      style={styles.root}
      testID="share-shape"
      onLayout={(e: LayoutChangeEvent) => setSize(e.nativeEvent.layout)}
    >
      <Map
        testID="map"
        style={styles.map}
        mapStyle={mapStyle}
        {...MAP_CHROME_OFF}
        {...FLAT_NORTH_UP}
        onRegionDidChange={onRegionDidChange}
        onPress={onMapPress}
        onLongPress={onMapPress}
      >
        <Camera ref={cameraRef} initialViewState={CONTINENTAL_US_VIEW} />
        {drawn ? (
          <SharedShapesLayer id="share-draft" shapes={[{ id: 'draft', shape: drawn }]} />
        ) : null}
        {isPin ? null : (
          <CornerHandles
            state={draw}
            frame={frame}
            dispatch={dispatch}
            label={
              kind === SharedShapeKind.Area ? DRAW_SUBJECTS.area.corners : shapeCopy.linePoints
            }
          />
        )}
      </Map>

      <Cross at={cross} />

      <EditPill
        title={title}
        style={{
          top: mapTop + mapChrome.inset,
          left: insets.left + sheet.pillShift + mapChrome.inset,
          right: insets.right + mapChrome.inset,
        }}
      >
        <PillButton label={shapeCopy.cancel} onPress={onClose} />
        <PillButton label={shapeCopy.send} onPress={send} disabled={!radio} primary />
      </EditPill>

      <DetentSheet
        testID="share-shape-sheet"
        surface="editor"
        mapTop={mapTop}
        mapHeight={sheetMap.height}
        mapLeft={insets.left}
        mapWidth={sheetMap.width}
        title={title}
        detent={detent}
        onDetent={setDetent}
        reduceMotion={reduceMotion}
        status={<PanelStatus text={panel.status} />}
        statusSpoken={panel.status}
        actions={<PanelTools>{panel.actions}</PanelTools>}
      >
        {panel.body}
      </DetentSheet>
    </View>
  );
}

const useStyles = makeUiStyles((ui) => ({
  root: { flex: 1, backgroundColor: ui.colors.card, overflow: 'hidden' },
  map: { flex: 1 },
  note: { ...uiText('body'), color: ui.colors['muted-foreground'] },
}));
