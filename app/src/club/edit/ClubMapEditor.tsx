import {
  EDIT_PADDING,
  isShortWindow,
  mapChrome,
  openMapInsets,
  sheetCovers,
  sheetLayout,
  type MapInsets,
  type SheetDetent,
  type SheetLayout,
} from '@huntclub/design';
import type { LatLon } from '@huntclub/mesh';
import {
  AREA_NAME_LABEL,
  canClose,
  checkArea,
  checkStand,
  DELETE_CONFIRM,
  DRAW_SUBJECTS,
  DRAW_TOOLS,
  drawnPolygon,
  drawProblem,
  drawReducer,
  drawStillNeeded,
  drawTitle,
  EDIT_MENU,
  EDIT_PILL,
  hasClubFeatures,
  isPlaced,
  newStand,
  PLACE_NAME_MAX,
  pluralize,
  polygonBounds,
  PUT_AT_CROSS,
  ringAcres,
  saveError,
  STAND_PLACE_STEP,
  STAND_PROBLEMS,
  STAND_TYPE_LABELS,
  STAND_TYPES,
  standDraft,
  standDraftName,
  standEditTitle,
  startDrawing,
  type DrawAction,
  type DrawState,
  type Bounds,
  type DrawSubject,
  type StandDraft,
  type StandType,
} from '@huntclub/shared';
import {
  Camera,
  Map,
  type CameraRef,
  type ViewStateChangeEvent,
} from '@maplibre/maplibre-react-native';
import { Crosshair, Pencil, Pentagon, Plus, Trash2, Undo2 } from 'lucide-react-native';
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  Pressable,
  Text,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { OptionButtons } from '../../components/OptionButtons';
import { baseOf, basemapStyle, CONTINENTAL_US_VIEW, DEFAULT_BASEMAP } from '../../map/basemaps';
import { AreaNames, AreasLayer } from '../../map/components/AreasLayer';
import { DetentSheet } from '../../map/components/DetentSheet';
import { MAP_CHROME_OFF } from '../../map/components/MapLayers';
import { PropertyLineLayer } from '../../map/components/PropertyLineLayer';
import { mapLabels } from '../../map/mapLabels';
import { useReduceMotion } from '../../hooks/useReduceMotion';
import { boundsAround, groundPoint, type CameraView } from '../../map/geo';
import { makeStyles, radii, sizes, spacing, textStyles } from '../../theme';
import { useClub, useClubMapPacks, type EditOutcome } from '../ClubProvider';
import { entitlementOf } from '../entitlement';
import type { ClubPlan, PlanArea, PlanStand } from '../store';
import { editCopy } from './copy';
import { Cross } from './Cross';
import { CornerHandles, DrawnShape, StandHandle, StandMarker } from './EditLayers';
import type { MapFrame } from './useMapDrag';
import { Alert, Button, TextField } from '../../ui';

/**
 * What the admin is changing: the property line, one stand or one area (new or saved). An area
 * has its name, and a saved one its Delete step (`confirming` once Delete area is tapped).
 */
type Edit =
  | { kind: 'line'; draw: DrawState }
  | { kind: 'stand'; draft: StandDraft }
  | { kind: 'area'; areaId?: string; name: string; draw: DrawState; confirming: boolean };

/**
 * What the editor can open on, as an admin would reach it from the editor at rest: the property
 * line (the menu's Edit property line), a new stand (Add stand: placed at the cross or by a tap)
 * or a saved area by its name (a tap on its name). The dev-only screenshot mode opens each.
 */
export type EditorOpening = { kind: 'line' } | { kind: 'stand' } | { kind: 'area'; name: string };

/** Starts the area editor: a new area, or a saved one with its name and corners. */
const areaEdit = (area?: PlanArea): Edit => ({
  kind: 'area',
  ...(area ? { areaId: area.id } : {}),
  name: area?.name ?? '',
  draw: startDrawing(area?.boundary),
  confirming: false,
});

/** The editor's pill's bottom, from the map's top. */
const PILL_BOTTOM = mapChrome.inset + mapChrome.pill.height;

const TYPE_OPTIONS = STAND_TYPES.map((type) => STAND_TYPE_LABELS[type]);
const typeOf = (label: string) =>
  STAND_TYPES.find((type) => STAND_TYPE_LABELS[type] === label) as StandType;

const lonLat = (p: LatLon): [number, number] => [p.lon, p.lat];

/** Where the editor opens: on the property, else its stands, else its map pack, else the US. */
function openingView(
  plan: ClubPlan,
  packBounds: [number, number, number, number] | undefined,
  padding: { top: number; bottom: number; left: number; right: number },
) {
  const bounds = plan.boundary
    ? polygonBounds(plan.boundary)
    : (boundsAround(plan.stands.map((s) => ({ lat: s.lat, lon: s.lon }))) ?? packBounds);
  return bounds ? { bounds, padding } : CONTINENTAL_US_VIEW;
}

/**
 * The club map editor (club admins only; docs/DESIGN.md "Map chrome" 7: editing is its own
 * mode). The map runs edge to edge with the property line and the stands; the pill names what
 * is being changed with Done and Cancel, and the map's own sheet (DetentSheet, laid out by the
 * shared `sheetLayout`: along the bottom, or on a short window the side sheet) holds the draw bar
 * at its peek and the fields above it. Every editor opens at the peek, so the cross keeps the
 * map. The property line: tap the map (or move it and use Add corner) to add corners, drag a
 * corner or use Move corner to the cross to move it, Remove corner, Undo, and a tap on the first
 * corner closes the shape. A stand: Add stand, then tap the map or Put at the cross; drag it to
 * move it; its name and type are a Show more away, and Done raises them if one is missing. An
 * area: Add area (or tap an area's name, or its row in the sheet) draws it with the property
 * line's tools; its name is a Show more away, and a saved area can be deleted after a confirm
 * step. The rules, words and tools are the web admin's (@huntclub/shared). Done saves on the phone at once
 * and sends when there is signal (edits.ts), so it all works offline, the same on iOS and Android.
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
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const reduceMotion = useReduceMotion();
  const { clubs, loadPlan, saveLine, saveStand, saveArea, deleteArea } = useClub();
  const club = clubs.find((c) => c.id === clubId);
  const canEdit = club?.role === 'admin' && hasClubFeatures(entitlementOf(club), now());
  const clubPacks = useClubMapPacks();
  const [plan, setPlan] = useState<ClubPlan | null>(null);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<CameraView | null>(null);
  const [size, setSize] = useState({ width: window.width, height: window.height });
  const [detent, setDetent] = useState<SheetDetent>('peek');
  const cameraRef = useRef<CameraRef>(null);
  // Where the camera fits next (a saved area's editor opening): moved once it is asked for.
  const [fit, setFit] = useState<{ bounds: Bounds; padding: MapInsets } | null>(null);
  useEffect(() => {
    if (fit) cameraRef.current?.fitBounds(fit.bounds, { padding: fit.padding });
  }, [fit]);

  const reloadPlan = useCallback(() => loadPlan(clubId).then(setPlan), [clubId, loadPlan]);

  const basemap = DEFAULT_BASEMAP;
  const onLight = baseOf(basemap) === 'topo';
  const clubPack = clubPacks.find((pack) => pack.clubId === clubId);
  const mapStyle = useMemo(() => basemapStyle(basemap, clubPack), [basemap, clubPack]);
  const frame: MapFrame | null = view ? { view, size } : null;
  // The map below the status bar, and the sheet on it (sheetLayout, as the Map tab lays it out).
  const short = isShortWindow(window.width, window.height);
  const mapTop = insets.top;
  const sheetMap = {
    width: Math.max(0, size.width - insets.left - insets.right),
    height: Math.max(0, size.height - mapTop - insets.bottom),
  };
  const sheet = sheetLayout(sheetMap, detent, 'editor', short);
  // The open map (openMapInsets, the web's rule): under the pill (the map's width here), clear
  // of the sheet, in the safe area; the editor fits the property into it, the cross at its middle.
  const open = (pad: number, at: SheetLayout = sheet) =>
    openMapInsets(at, { top: PILL_BOTTOM, pad, pillWidth: Infinity });
  const onScreen = (o: MapInsets) => ({
    top: mapTop + o.top,
    right: insets.right + o.right,
    bottom: insets.bottom + o.bottom,
    left: insets.left + o.left,
  });
  const cross = openMapCross(sheetMap, sheet, { top: mapTop, left: insets.left });
  const atCross = frame ? groundPoint(cross, frame.view, frame.size) : null;

  /**
   * Every editor opens with the sheet at its peek: placing comes first, the cross keeps the map.
   * A saved area's editor fits the area itself into the open map, so its corners spread out.
   */
  const begin = (next: Edit | null, fit?: PlanArea) => {
    setEdit(next);
    setError(null);
    setNameError(null);
    if (next) setMessage(null);
    setDetent('peek');
    // The editor opens at its peek, so the area fits the open map above (or beside) the peek.
    const peek = sheetLayout(sheetMap, 'peek', 'editor', short);
    if (fit)
      setFit({ bounds: polygonBounds(fit.boundary), padding: onScreen(open(EDIT_PADDING, peek)) });
  };
  const editArea = (area: PlanArea) => begin(areaEdit(area), area);
  const openArea = (id: string) => {
    const area = plan?.areas.find((a) => a.id === id);
    if (area) editArea(area);
  };
  const editLine = (line = plan?.boundary) =>
    begin({ kind: 'line', draw: startDrawing(line ?? undefined) });
  const addStand = () => begin({ kind: 'stand', draft: newStand() });
  /** Brings the fields and what to fix into view. */
  const reveal = () => setDetent((d) => (d === 'peek' ? 'half' : d));
  const fail = (message: string | null) => {
    setError(message);
    if (message) reveal();
  };
  const dispatch = (action: DrawAction) => {
    setError(null);
    setEdit((e) => (e && e.kind !== 'stand' ? { ...e, draw: drawReducer(e.draw, action) } : e));
  };
  const placeStand = (to: LatLon) =>
    setEdit((e) => (e?.kind === 'stand' ? { ...e, draft: { ...e.draft, ...to } } : e));

  const finish = async (
    noun: string,
    save: () => Promise<EditOutcome>,
    said: (noun: string, outcome: EditOutcome) => string = editCopy.saved,
  ) => {
    setBusy(true);
    try {
      const outcome = await save();
      begin(null);
      setMessage(said(noun, outcome));
      await reloadPlan();
    } catch (e) {
      fail(saveError(e, noun));
    } finally {
      setBusy(false);
    }
  };
  const done = () => {
    if (!edit) return;
    if (edit.kind === 'line') {
      const subject = DRAW_SUBJECTS.line;
      const problem = drawProblem(edit.draw, subject.rule);
      if (problem) return fail(drawStillNeeded(subject, problem));
      return void finish(subject.noun, () => saveLine(clubId, drawnPolygon(edit.draw)));
    }
    if (edit.kind === 'area') {
      // The shared area rules first (its name, then its shape): an area they refuse is never saved.
      const checked = checkArea(edit.name, edit.draw);
      if (typeof checked === 'string') return fail(checked);
      const { areaId } = edit;
      return void finish(DRAW_SUBJECTS.area.noun, () =>
        saveArea(clubId, { areaId, fields: checked }),
      );
    }
    // The shared stand schema first: a stand it refuses is never saved.
    const checked = checkStand(edit.draft);
    const unnamed = checked === STAND_PROBLEMS.name;
    setNameError(unnamed ? checked : null);
    if (typeof checked === 'string') {
      fail(unnamed ? null : checked);
      return reveal();
    }
    const fields = { name: checked.name, type: checked.type, lat: checked.lat, lon: checked.lon };
    return void finish('stand', () => saveStand(clubId, { standId: edit.draft.id, fields }));
  };

  const onMapPress = (event: NativeSyntheticEvent<{ lngLat: [number, number] }>) => {
    const [lon, lat] = event.nativeEvent.lngLat;
    if (edit?.kind === 'stand') placeStand({ lat, lon });
    else if (edit)
      dispatch(
        edit.draw.closed ? { type: 'select', index: null } : { type: 'add', at: [lon, lat] },
      );
  };
  const onRegionDidChange = (event: NativeSyntheticEvent<ViewStateChangeEvent>) => {
    const { center, zoom, bearing } = event.nativeEvent;
    setView({ center: { lon: center[0], lat: center[1] }, zoom, bearing: bearing ?? 0 });
  };

  // Once the plan is here, opens on what `opening` names, through the menu's own steps.
  const openOn = useEffectEvent((on: EditorOpening, loaded: ClubPlan) => {
    if (on.kind === 'line') editLine(loaded.boundary);
    else if (on.kind === 'stand') addStand();
    else {
      const area = loaded.areas.find((a) => a.name === on.name);
      if (area) editArea(area);
    }
  });
  useEffect(() => {
    if (!canEdit) return;
    void loadPlan(clubId).then((loaded) => {
      setPlan(loaded);
      if (opening) openOn(opening, loaded);
    });
  }, [canEdit, clubId, loadPlan, opening]);

  if (!canEdit) {
    return (
      <View style={[styles.root, styles.refused, { paddingTop: insets.top + spacing.lg }]}>
        <Text style={styles.body}>{editCopy.adminsOnly}</Text>
        <Button variant="outline" label={editCopy.close} onPress={onClose} />
      </View>
    );
  }

  const editingId = edit?.kind === 'stand' ? edit.draft.id : undefined;
  const editingArea = edit?.kind === 'area' ? edit.areaId : undefined;
  const shownAreas = plan?.areas.filter((a) => a.id !== editingArea) ?? [];
  // The areas' names where they fit (the shared rule, as on the Map tab), clear of the stands
  // and never under the sheet (`sheetCovers`). At rest each opens its area; while editing they
  // are names only.
  const labels =
    frame && plan
      ? mapLabels(
          plan.stands.map((s) => ({ id: s.id, name: s.name, type: s.type, position: s })),
          shownAreas,
          frame.view,
          frame.size,
          null,
          sheetCovers(sheet, sheetMap, { x: insets.left, y: mapTop }),
        ).areas
      : [];
  const areaName = (id: string) => plan?.areas.find((a) => a.id === id)?.name ?? '';
  const subject: DrawSubject | null =
    edit?.kind === 'line' ? DRAW_SUBJECTS.line : edit?.kind === 'area' ? DRAW_SUBJECTS.area : null;
  const title = !edit
    ? (club?.name ?? editCopy.title)
    : edit.kind === 'stand'
      ? standEditTitle(edit.draft)
      : drawTitle(subject!);
  const panel: Panel = !edit
    ? restPanel({
        hasLine: !!plan?.boundary,
        areas: plan?.areas ?? [],
        message,
        onMenu: () => setDetent((d) => (d === 'peek' ? 'half' : d)),
        onLine: () => editLine(),
        onAddStand: addStand,
        onAddArea: () => begin(areaEdit()),
        onArea: openArea,
      })
    : edit.kind !== 'stand'
      ? shapePanel({
          subject: subject!,
          state: edit.draw,
          dispatch,
          atCross,
          error,
          fields:
            edit.kind === 'area' ? (
              <AreaFields
                name={edit.name}
                onName={(name) => setEdit({ ...edit, name })}
                onNameFocus={() => setDetent('full')}
                {...(edit.areaId
                  ? {
                      confirming: edit.confirming,
                      onConfirming: (confirming: boolean) => setEdit({ ...edit, confirming }),
                      onDelete: () => {
                        const { areaId } = edit;
                        if (!areaId) return;
                        void finish(
                          DRAW_SUBJECTS.area.noun,
                          () => deleteArea(clubId, areaId),
                          editCopy.deleted,
                        );
                      },
                    }
                  : {})}
                busy={busy}
              />
            ) : null,
        })
      : standPanel({
          draft: edit.draft,
          onChange: (draft) => setEdit({ kind: 'stand', draft }),
          onPutAtCross: () => atCross && placeStand(atCross),
          canPutAtCross: atCross !== null,
          onNameFocus: () => setDetent('full'),
          nameError,
          error,
        });

  return (
    <View
      style={styles.root}
      testID="club-map-editor"
      onLayout={(e: LayoutChangeEvent) => setSize(e.nativeEvent.layout)}
    >
      {plan ? (
        <Map
          testID="map"
          style={styles.map}
          mapStyle={mapStyle}
          {...MAP_CHROME_OFF}
          touchRotate={false}
          onRegionDidChange={onRegionDidChange}
          onPress={onMapPress}
        >
          <Camera
            ref={cameraRef}
            initialViewState={openingView(plan, clubPack?.bounds, onScreen(open(EDIT_PADDING)))}
          />
          <AreasLayer id="club-areas" areas={shownAreas} onLight={onLight} />
          {plan.boundary && edit?.kind !== 'line' ? (
            <PropertyLineLayer id="club-line" shape={plan.boundary} onLight={onLight} />
          ) : null}
          <AreaNames
            labels={labels}
            {...(edit
              ? {}
              : { onPress: openArea, spoken: (id) => editCopy.areaName(areaName(id)) })}
          />
          {edit && edit.kind !== 'stand' ? (
            <>
              <DrawnShape state={edit.draw} onLight={onLight} />
              <CornerHandles
                state={edit.draw}
                frame={frame}
                dispatch={dispatch}
                label={subject!.corners}
              />
            </>
          ) : null}
          {plan.stands
            .filter((s) => s.id !== editingId)
            .map((s: PlanStand) => (
              <StandMarker
                key={s.id}
                id={s.id}
                name={s.name}
                type={s.type}
                at={s}
                onPress={() => (edit ? undefined : begin({ kind: 'stand', draft: standDraft(s) }))}
              />
            ))}
          {edit?.kind === 'stand' && isPlaced(edit.draft) ? (
            <StandHandle
              name={standDraftName(edit.draft)}
              type={edit.draft.type}
              at={edit.draft}
              frame={frame}
              onMove={placeStand}
            />
          ) : null}
        </Map>
      ) : null}

      {edit ? <Cross at={cross} /> : null}

      <View
        testID="edit-pill"
        style={[
          styles.pill,
          {
            top: mapTop + mapChrome.inset,
            // Beside a side sheet that reaches it, as the Map tab's pill (sheetLayout).
            left: insets.left + sheet.pillShift + mapChrome.inset,
            right: insets.right + mapChrome.inset,
          },
        ]}
        accessibilityRole="toolbar"
        accessibilityLabel={title}
      >
        <Text style={styles.pillTitle}>{title}</Text>
        {edit ? (
          <>
            <PillButton label={EDIT_PILL.cancel} onPress={() => begin(null)} disabled={busy} />
            <PillButton
              label={busy ? EDIT_PILL.saving : EDIT_PILL.done}
              onPress={done}
              disabled={busy}
              primary
            />
          </>
        ) : (
          <PillButton label={editCopy.close} onPress={onClose} />
        )}
      </View>

      <DetentSheet
        testID="edit-sheet"
        surface="editor"
        mapTop={mapTop}
        mapHeight={sheetMap.height}
        mapLeft={insets.left}
        mapWidth={sheetMap.width}
        title={title}
        detent={detent}
        onDetent={setDetent}
        reduceMotion={reduceMotion}
        status={<Text style={styles.status}>{panel.status}</Text>}
        statusSpoken={panel.status}
        actions={<View style={styles.tools}>{panel.actions}</View>}
      >
        {panel.body}
      </DetentSheet>
    </View>
  );
}

/**
 * The middle of the open map (docs/DESIGN.md "Map chrome" 7), in points on the screen: below the
 * pill and clear of the sheet as `sheetLayout` puts it (above a bottom sheet; beside a taller
 * side sheet, or above its peek). Add corner, Move corner to the cross and Put at the cross put
 * things here.
 */
export function openMapCross(
  map: { width: number; height: number },
  sheet: SheetLayout,
  at: { top: number; left: number },
): { x: number; y: number } {
  const open = openMapInsets(sheet, { top: PILL_BOTTOM, pad: 0, pillWidth: Infinity });
  return {
    x: at.left + (open.left + map.width - open.right) / 2,
    y: at.top + (open.top + map.height - open.bottom) / 2,
  };
}

/** What a mode puts in the sheet: its one line, the draw bar (the peek) and its fields. */
type Panel = { status: string; actions: ReactNode; body: ReactNode };

/**
 * At rest: the one Add menu (docs/DESIGN.md "Map chrome" 7, as the web's "+ Add"): its button in
 * the peek raises the sheet to the menu, Add stand, Add area and Draw (or Edit) property line;
 * then the club's areas, each opening in the area editor; and what the last change did.
 */
function restPanel(props: {
  hasLine: boolean;
  areas: readonly PlanArea[];
  message: string | null;
  onMenu: () => void;
  onLine: () => void;
  onAddStand: () => void;
  onAddArea: () => void;
  onArea: (id: string) => void;
}): Panel {
  return {
    status: props.message ?? editCopy.restHow,
    actions: (
      <Button
        variant="outline"
        icon={Plus}
        label={EDIT_MENU.open.label}
        spoken={EDIT_MENU.open.name}
        onPress={props.onMenu}
      />
    ),
    body: (
      <>
        {props.message ? (
          <Alert variant="success" live>
            {props.message}
          </Alert>
        ) : null}
        <Menu>
          <MenuRow icon={Plus} label={EDIT_MENU.addStand} onPress={props.onAddStand} />
          <MenuRow icon={Plus} label={EDIT_MENU.addArea} onPress={props.onAddArea} />
          <MenuRow icon={Pentagon} label={EDIT_MENU.line(props.hasLine)} onPress={props.onLine} />
        </Menu>
        {props.areas.length ? (
          <>
            <LabelText text={editCopy.areas} />
            {props.areas.map((area) => (
              <MenuRow
                key={area.id}
                icon={Pencil}
                label={area.name}
                spoken={EDIT_MENU.edit(area.name)}
                onPress={() => props.onArea(area.id)}
              />
            ))}
          </>
        ) : null}
      </>
    ),
  };
}

/**
 * Drawing a shape (the property line, an area): the count, the tools (the web's draw bar), how,
 * the subject's own fields (an area's name and delete), and what to fix.
 */
function shapePanel(props: {
  subject: DrawSubject;
  state: DrawState;
  dispatch: (action: DrawAction) => void;
  atCross: LatLon | null;
  error: string | null;
  fields: ReactNode;
}): Panel {
  const { state, dispatch, atCross, subject } = props;
  const problem = drawProblem(state, subject.rule);
  const still = state.closed && problem ? drawStillNeeded(subject, problem) : null;
  const selected = state.selected;
  const acres =
    state.closed && !problem ? `, ${pluralize(Math.round(ringAcres(state.corners)), 'acre')}` : '';
  return {
    status: `${pluralize(state.corners.length, 'corner')}${acres}`,
    actions: (
      <>
        {state.closed ? null : (
          <Tool
            icon={Plus}
            label={DRAW_TOOLS.add}
            disabled={!atCross}
            onPress={() => atCross && dispatch({ type: 'add', at: lonLat(atCross) })}
          />
        )}
        <Tool
          icon={Crosshair}
          label={editCopy.moveToCross}
          disabled={selected === null || !atCross}
          onPress={() =>
            selected !== null &&
            atCross &&
            dispatch({ type: 'move', index: selected, to: lonLat(atCross), record: true })
          }
        />
        <Tool
          icon={Undo2}
          label={DRAW_TOOLS.undo}
          disabled={!state.history.length}
          onPress={() => dispatch({ type: 'undo' })}
        />
        <Tool
          icon={Trash2}
          label={DRAW_TOOLS.remove}
          disabled={selected === null}
          onPress={() => selected !== null && dispatch({ type: 'remove', index: selected })}
        />
        {state.closed ? null : (
          <Tool
            icon={Pentagon}
            label={DRAW_TOOLS.close}
            disabled={!canClose(state)}
            onPress={() => dispatch({ type: 'close' })}
          />
        )}
      </>
    ),
    body: (
      <>
        <HowText>{state.closed ? editCopy.lineHow.closed : editCopy.lineHow.open}</HowText>
        {props.fields}
        {still && still !== props.error ? <ProblemText text={still} /> : null}
        <ErrorText error={props.error} />
      </>
    ),
  };
}

/** Placing a stand: the next step and Put at the cross at the peek; its name and type above. */
function standPanel(props: {
  draft: StandDraft;
  onChange: (draft: StandDraft) => void;
  onPutAtCross: () => void;
  canPutAtCross: boolean;
  onNameFocus: () => void;
  nameError: string | null;
  error: string | null;
}): Panel {
  const { draft } = props;
  const placed = isPlaced(draft);
  return {
    status: placed ? STAND_PLACE_STEP.placed : STAND_PLACE_STEP.unplaced,
    actions: (
      <Tool
        icon={Crosshair}
        label={PUT_AT_CROSS}
        disabled={!props.canPutAtCross}
        onPress={props.onPutAtCross}
      />
    ),
    body: (
      <>
        <HowText>{placed ? editCopy.standHow.placed : editCopy.standHow.unplaced}</HowText>
        <TextField
          label={editCopy.standName}
          value={draft.name}
          maxLength={PLACE_NAME_MAX}
          onFocus={props.onNameFocus}
          onChangeText={(name) => props.onChange({ ...draft, name })}
          {...(props.nameError ? { error: props.nameError } : {})}
        />
        <LabelText text={editCopy.standType} />
        <OptionButtons
          options={TYPE_OPTIONS}
          selected={STAND_TYPE_LABELS[draft.type]}
          onPress={(label) => props.onChange({ ...draft, type: typeOf(label) })}
        />
        <ErrorText error={props.error} />
      </>
    ),
  };
}

/**
 * An area's own fields while its shape is drawn: its name, and for a saved area Delete area,
 * then a confirm step that names what goes (DELETE_CONFIRM, the web's words).
 */
function AreaFields(props: {
  name: string;
  onName: (name: string) => void;
  onNameFocus: () => void;
  confirming?: boolean;
  onConfirming?: (confirming: boolean) => void;
  onDelete?: () => void;
  busy: boolean;
}) {
  const styles = useStyles();
  const noun = DRAW_SUBJECTS.area.noun;
  const deleteLabel = DELETE_CONFIRM.action(noun);
  return (
    <>
      <TextField
        label={AREA_NAME_LABEL}
        value={props.name}
        maxLength={PLACE_NAME_MAX}
        onFocus={props.onNameFocus}
        onChangeText={props.onName}
      />
      {props.onDelete && props.onConfirming ? (
        props.confirming ? (
          <View style={styles.confirm} accessibilityRole="alert">
            <ProblemText text={DELETE_CONFIRM.question(noun, props.name)} />
            <View style={styles.confirmActions}>
              <Button
                variant="destructive"
                icon={Trash2}
                label={deleteLabel}
                onPress={props.onDelete}
                {...(props.busy ? { disabled: true } : {})}
              />
              <Button
                variant="outline"
                label={DELETE_CONFIRM.keep}
                onPress={() => props.onConfirming?.(false)}
                {...(props.busy ? { disabled: true } : {})}
              />
            </View>
          </View>
        ) : (
          <View style={styles.confirmActions}>
            {/* Filled destructive is for the confirm step only (redesign spec 1.2). */}
            <Button
              variant="outline"
              icon={Trash2}
              label={deleteLabel}
              onPress={() => props.onConfirming?.(true)}
            />
          </View>
        )
      ) : null}
    </>
  );
}

/** The Add menu's rows, named as its button is. */
function Menu({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.menu} accessibilityRole="menu" accessibilityLabel={EDIT_MENU.open.name}>
      {children}
    </View>
  );
}

/** One row of the resting sheet: a menu item or a saved area, a full-width 48 px button. */
function MenuRow(props: {
  icon: typeof Plus;
  label: string;
  /** Its spoken name, when it is not the label alone (an area's "Edit North 40"). */
  spoken?: string;
  onPress: () => void;
}) {
  return (
    <Button
      variant="ghost"
      icon={props.icon}
      label={props.label}
      {...(props.spoken ? { spoken: props.spoken } : {})}
      onPress={props.onPress}
    />
  );
}

function HowText({ children }: { children: string }) {
  const styles = useStyles();
  return <Text style={styles.how}>{children}</Text>;
}

function ProblemText({ text }: { text: string }) {
  const styles = useStyles();
  return <Text style={styles.problem}>{text}</Text>;
}

function LabelText({ text }: { text: string }) {
  const styles = useStyles();
  return <Text style={styles.label}>{text}</Text>;
}

/** A draw tool: a 48 px icon button with its name spoken (as the web's draw bar), or with words. */
function Tool(props: {
  icon: typeof Plus;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  /** Its name beside the icon (the resting sheet's two actions), not only spoken. */
  words?: boolean;
}) {
  return (
    <Button
      variant="outline"
      size={props.words ? 'default' : 'icon'}
      icon={props.icon}
      label={props.label}
      onPress={props.onPress}
      {...(props.disabled ? { disabled: true } : {})}
    />
  );
}

function ErrorText({ error }: { error: string | null }) {
  const styles = useStyles();
  if (!error) return null;
  return (
    <Text style={styles.error} accessibilityLiveRegion="polite" accessibilityRole="alert">
      {error}
    </Text>
  );
}

/** A word button in the pill, one tap target tall; Done is the one main action (orange). */
function PillButton(props: {
  label: string;
  onPress: () => void;
  primary?: boolean;
  disabled?: boolean;
}) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      accessibilityState={{ disabled: !!props.disabled }}
      disabled={props.disabled}
      onPress={props.onPress}
      style={({ pressed }) => [
        styles.pillButton,
        props.primary && styles.pillPrimary,
        pressed && (props.primary ? styles.pillPrimaryPressed : styles.pillPressed),
      ]}
    >
      <Text style={[styles.pillLabel, props.primary && styles.pillPrimaryLabel]}>
        {props.label}
      </Text>
    </Pressable>
  );
}

const useStyles = makeStyles((theme) => ({
  root: { flex: 1, backgroundColor: theme.colors.plate, overflow: 'hidden' },
  refused: { padding: spacing.lg, gap: spacing.md },
  map: { flex: 1 },
  body: { ...textStyles.body, color: theme.colors.text },
  // The one top pill, as on the map: a plate floating over the imagery.
  pill: {
    position: 'absolute',
    minHeight: mapChrome.pill.height,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    backgroundColor: theme.colors.plate,
  },
  pillTitle: { ...textStyles.label, color: theme.colors.text, flex: 1 },
  pillButton: {
    minHeight: sizes.minTapTarget,
    minWidth: sizes.minTapTarget,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.full,
  },
  pillPressed: { backgroundColor: theme.colors.raised },
  pillPrimary: { backgroundColor: theme.colors.accent },
  pillPrimaryPressed: { backgroundColor: theme.colors.accentBorder },
  pillLabel: { ...textStyles.button, color: theme.colors.text },
  pillPrimaryLabel: { color: theme.colors.onAccent },
  // The sheet's peek: its one line, and the draw bar (wrapping on a narrow side sheet).
  status: { ...textStyles.readoutInline, color: theme.colors.text },
  tools: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    // 40 px buttons 8 apart: their 48 hit areas touch but never overlap.
    gap: spacing.sm,
    paddingBottom: spacing.xs,
  },
  how: { ...textStyles.body, color: theme.colors.text, flexShrink: 1, flexGrow: 1 },
  label: { ...textStyles.label, color: theme.colors.text },
  problem: { ...textStyles.label, color: theme.colors.text },
  error: { ...textStyles.label, color: theme.colors.danger },
  menu: { gap: spacing.xs },
  confirm: { gap: spacing.sm },
  confirmActions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
}));
