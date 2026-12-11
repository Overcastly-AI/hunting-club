import {
  EDIT_PADDING,
  isShortWindow,
  mapChrome,
  sheetCovers,
  sheetDetentHeights,
  sheetLayout,
  type MapInsets,
  type SheetDetent,
} from '@huntclub/design';
import type { LatLon } from '@huntclub/mesh';
import {
  ZONE_NAME_LABEL,
  asksToFindLand,
  CLUB_MAP_LAYER_CHOICES,
  FIND_YOUR_LAND,
  placeSearchNear,
  hideLegend,
  keepHiddenLegends,
  MAP_RESET_CAMERA,
  mapLegends,
  mapOpeningKey,
  mapResetTarget,
  openLegend,
  overlayOpacity,
  showLegend,
  toggleLegend,
  type LayerChoices,
  type MapOpening,
  type MapResetTarget,
  type OverlayId,
  type PlaceResult,
  acresText,
  canAddProperty,
  checkZone,
  checkProperty,
  checkStand,
  DELETE_CONFIRM,
  DRAW_SUBJECTS,
  drawReducer,
  drawTitle,
  EDIT_MENU,
  EDIT_PILL,
  hasClubFeatures,
  isPlaced,
  newStand,
  PLACE_NAME_MAX,
  polygonBounds,
  PROPERTY_ACRES,
  PROPERTY_NAME_LABEL,
  PROPERTY_PROBLEMS,
  propertyLabel,
  suggestedPropertyName,
  zonesOfProperty,
  snapDrawAction,
  zoneSnapTargets,
  suggestedZoneName,
  zoneFindings,
  fixThisZoneNote,
  PUT_AT_CROSS,
  saveError,
  STAND_PLACE_STEP,
  STAND_NOUN,
  STAND_PROBLEMS,
  STAND_TYPE_LABELS,
  STAND_TYPES,
  standDraft,
  standDraftName,
  standEditTitle,
  standsShown,
  startDrawing,
  carryStand,
  dropStand,
  liftStand,
  STAND_MENU_ACTIONS,
  STAND_MOVE,
  undoMove,
  UNDO_WINDOW_MS,
  type StandLift,
  type StandMenuAction,
  type StandMove,
  type DrawAction,
  type DrawState,
  type Bounds,
  type DrawSubject,
  type StandDraft,
  type StandType,
  propertyNamePlaces,
  propertyOfLabelId,
} from '@huntclub/shared';
import {
  Camera,
  Map,
  type CameraRef,
  type ViewStateChangeEvent,
} from '@maplibre/maplibre-react-native';
import {
  Crosshair,
  Move,
  Pencil,
  Pentagon,
  Plus,
  Trash2,
  TriangleAlert,
  Undo2,
} from 'lucide-react-native';
import { useCallback, useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';
import {
  Text,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { OptionButtons } from '../../components/OptionButtons';
import {
  MapGround,
  MapStyleThemeProvider,
  MapSurfaces,
  useSurfaceThemes,
} from '../../map/mapStyleTheme';
import { useMapStyle } from '../../map/useMapStyle';
import { clubPacksFor, propertyBounds } from '../../map/clubGround';
import { ZoneNames, ZonesLayer } from '../../map/components/ZonesLayer';
import { DetentSheet, useMeasuredPeek } from '../../map/components/DetentSheet';
import { LayersSheet } from '../../map/components/LayersSheet';
import { GROUP_WIDTH, MapControls } from '../../map/components/MapControls';
import { FLAT_NORTH_UP, MAP_CHROME_OFF } from '../../map/components/MapLayers';
import { MapLegend } from '../../map/components/MapLegend';
import { PlaceSearchPlate } from '../../map/components/PlaceSearchPlate';
import { PropertyLineLayer } from '../../map/components/PropertyLineLayer';
import { mapLabels, splitPropertyNames } from '../../map/mapLabels';
import { flyToPlace, flyToPosition, initialViewOf, moveCameraTo } from '../../map/resetCamera';
import { useSavedMaps } from '../../map/useMapPacks';
import { useYourLocation } from '../../map/useYourLocation';
import { YouMarker } from '../../map/components/YouMarker';
import { useMapOpening } from '../../map/useMapOpening';
import { FindMeControl } from '../../map/components/FindMeControl';
import { useReduceMotion } from '../../hooks/useReduceMotion';
import { cameraViewOf, groundPoint, type CameraView } from '../../map/geo';
import { makeUiStyles, spacing, uiText, uiThemes, useTextScale } from '../../theme';
import { useClub, useClubMapPacks } from '../ClubProvider';
import { entitlementOf } from '../entitlement';
import { RefusedEdits } from '../RefusedEdits';
import type { ClubPlan, PlanZone, PlanProperty, PlanStand } from '../store';
import { editCopy } from './copy';
import { Cross } from './Cross';
import { CornerHandles, DrawnShape, ShapeHandle, StandHandle, StandMarker } from './EditLayers';
import {
  EditPill,
  ErrorText,
  HowText,
  LabelText,
  openMapCross,
  PanelStatus,
  PanelTools,
  openMapPadding,
  PILL_BOTTOM,
  PillButton,
  ProblemText,
  shapePanel,
  Tool,
  type Panel,
} from './ShapeTools';
import type { MapFrame } from './useMapDrag';
import { Alert, Button, TextField } from '../../ui';

/**
 * What the admin is changing: one property, one stand or one zone (new or saved). A property has
 * its name and its deeded acres (typed, or blank for its line's); a zone its name; a saved one
 * its Delete step (DeleteStep).
 */
type Edit =
  | { kind: 'property'; propertyId?: string; name: string; acres: string; draw: DrawState }
  /** `deleting`: opened by its menu's Delete, at the confirm step. */
  | { kind: 'stand'; draft: StandDraft; deleting?: boolean }
  | { kind: 'zone'; zoneId?: string; name: string; draw: DrawState };

/**
 * What the editor can open on, as an admin would reach it from the editor at rest: a property (a
 * saved one by its name, as a tap on its name opens it; else the first, or a new one when the
 * club has none, as Add property), a new stand (Add stand: placed at the cross or by a tap), a
 * saved area by its name (a tap on its name) or Search for a place (its control). The dev-only
 * screenshot mode opens each.
 */
export type EditorOpening =
  | { kind: 'property'; name?: string }
  | { kind: 'stand' }
  | { kind: 'zone'; name: string }
  | { kind: 'search' };

/** The editor's panels over the map at rest: Layers, or Search for a place. */
type EditorPanel = 'layers' | 'search' | null;

/**
 * The picker's rows the editor leaves out: it always draws the club's stands and zones (they are
 * what it edits), and it shows no hunters or wind.
 */
const EDITOR_HIDDEN_LAYERS = ['stands', 'areas', 'hunters', 'scent'] as const;

/**
 * Starts the zone editor: a new zone (with its suggested name, the next free "Zone N"), or a
 * saved one with its name and corners.
 */
const zoneEdit = (zone: PlanZone | undefined, suggestedName: string): Edit => ({
  kind: 'zone',
  ...(zone ? { zoneId: zone.id } : {}),
  name: zone?.name ?? suggestedName,
  draw: startDrawing(zone?.boundary),
});

/** Starts the property editor: a new property (with its suggested name), or a saved one. */
const propertyEdit = (property: PlanProperty | undefined, suggestedName: string): Edit => ({
  kind: 'property',
  ...(property ? { propertyId: property.id } : {}),
  name: property?.name ?? suggestedName,
  acres: acresText(property?.acreage),
  draw: startDrawing(property?.boundary),
});

const TYPE_OPTIONS = STAND_TYPES.map((type) => STAND_TYPE_LABELS[type]);
const typeOf = (label: string) =>
  STAND_TYPES.find((type) => STAND_TYPE_LABELS[type] === label) as StandType;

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
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const reduceMotion = useReduceMotion();
  const {
    clubs,
    refusedEdits,
    loadPlan,
    saveProperty,
    saveStand,
    saveZone,
    deleteProperty,
    deleteStand,
    deleteZone,
  } = useClub();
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
  // A stand picked up at rest (held, or its menu's Move).
  const [lift, setLift] = useState<StandLift | null>(null);
  // The stand whose menu is open (Move, Edit, Delete), and one put down until its save shows.
  const [menuId, setMenuId] = useState<string | null>(null);
  const [placing, setPlacing] = useState<{ id: string; at: LatLon } | null>(null);
  // The last move, while Undo is offered (UNDO_WINDOW_MS).
  const [undo, setUndo] = useState<StandMove | null>(null);
  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), UNDO_WINDOW_MS);
    return () => clearTimeout(timer);
  }, [undo]);
  // Where the camera fits next (a saved area's editor opening): moved once it is asked for.
  const [fit, setFit] = useState<{ bounds: Bounds; padding: MapInsets } | null>(null);
  useEffect(() => {
    if (fit) cameraRef.current?.fitBounds(fit.bounds, { padding: fit.padding });
  }, [fit]);

  const reloadPlan = useCallback(() => loadPlan(clubId).then(setPlan), [clubId, loadPlan]);

  // The layers: the shared picker, opening on Hybrid (the photos with states, counties, towns and
  // roads named) so an admin can find the land. They last while the editor is open.
  const [choices, setStoredChoices] = useState<LayerChoices>(CLUB_MAP_LAYER_CHOICES);
  const [hiddenLegends, setHiddenLegends] = useState<OverlayId[]>([]);
  const [openLegends, setOpenLegends] = useState<OverlayId[]>([]);
  const setChoices = (next: LayerChoices) => {
    setStoredChoices(next);
    setHiddenLegends((hidden) => keepHiddenLegends(hidden, next));
    setOpenLegends((open) => keepHiddenLegends(open, next));
  };
  const legends = mapLegends(choices, hiddenLegends, openLegends);
  const [overMap, setOverMap] = useState<EditorPanel>(null);
  const ownPacks = clubPacks.filter((pack) => pack.clubId === clubId);
  const basemapPacks = clubPacksFor(ownPacks, choices.basemap);
  const textScale = useTextScale().scale;
  const { style: mapStyle, onLight, theme: styleTheme } = useMapStyle(choices, basemapPacks);
  /** The map's style: its marks and words draw in it, the surfaces over it in its theme. */
  const drawnIn = { theme: styleTheme, basemap: choices.basemap };
  const surfaces = useSurfaceThemes(drawnIn)!;
  const frame: MapFrame | null = view ? { view, size } : null;
  // The map below the status bar, and the sheet on it (sheetLayout, as the Map tab lays it out).
  const short = isShortWindow(window.width, window.height);
  const mapTop = insets.top;
  const sheetMap = {
    width: Math.max(0, size.width - insets.left - insets.right),
    height: Math.max(0, size.height - mapTop - insets.bottom),
  };
  // From the sheet's heights as it draws them (a peek measured taller is never cut).
  const measured = useMeasuredPeek();
  const heights = sheetDetentHeights(sheetMap.height, 'editor', short, measured.measuredPeek);
  const sheet = sheetLayout(sheetMap, detent, 'editor', short, heights[detent]);
  const peekLayout = sheetLayout(sheetMap, 'peek', 'editor', short, heights.peek);
  // The legend chips sit above the sheet's peek (or beside a side sheet), as on the Map tab.
  const peekFooter = peekLayout.footer;
  // The icon group and the search plate sit under the pill.
  const chromeTop = mapTop + PILL_BOTTOM + spacing.sm;
  // The open map (openMapPadding): the editor fits the property into it, the cross at its middle.
  const safe = { top: mapTop, right: insets.right, bottom: insets.bottom, left: insets.left };
  const cross = openMapCross(sheetMap, sheet, { top: mapTop, left: insets.left });
  const atCross = frame ? groundPoint(cross, frame.view, frame.size) : null;

  // Where the editor opens: the shared mapOpening (the club's ground; else you, when location is
  // already allowed and the phone has a fix; else where the phone last was; else the zone saved
  // here last; else the phone's region, where it asks the admin to find their land). Find me (the
  // reset) goes to the shared mapResetTarget.
  const { position: you, accuracy, locate } = useYourLocation({ watchIfAllowed: true });
  const savedMaps = useSavedMaps();
  const ground = plan
    ? propertyBounds({
        properties: plan.properties,
        zones: plan.zones,
        packs: basemapPacks.length ? basemapPacks : ownPacks,
        stands: plan.stands.map((s) => ({ position: { lat: s.lat, lon: s.lon } })),
      })
    : undefined;
  const target = mapResetTarget({ you, ground, savedMaps });
  // It opens on the club's ground, as the web admin's club map does.
  const opensOn = useMapOpening({ ground, you, savedMaps });
  const fitPadding = () => openMapPadding(sheet, EDIT_PADDING, safe);
  const stayPut = () =>
    view &&
    cameraRef.current?.easeTo({ center: [view.center.lon, view.center.lat], ...MAP_RESET_CAMERA });
  const moveTo = (to: MapResetTarget | MapOpening, at?: { duration: number }) =>
    moveCameraTo(cameraRef.current, to, fitPadding(), stayPut, at);
  // A better place arriving (the fix, the saved areas) moves the map there, until the admin moves
  // it by hand or opens an editor.
  const movedByHand = useRef(false);
  const targetKey = mapOpeningKey(opensOn);
  const openOnTarget = useEffectEvent(() => {
    if (!movedByHand.current && !edit && plan)
      moveTo(opensOn, opensOn.kind === 'you' ? undefined : { duration: 0 });
  });
  useEffect(() => {
    if (targetKey) openOnTarget();
  }, [targetKey]);
  // Find your land: asked while the editor knows nowhere to open, until closed or answered.
  const [findLandClosed, setFindLandClosed] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locationNote, setLocationNote] = useState<string | null>(null);
  const searching =
    !edit && (overMap === 'search' || (!!plan && asksToFindLand(opensOn) && !findLandClosed));
  const closeSearch = () => {
    setOverMap(null);
    setFindLandClosed(true);
    setLocationNote(null);
  };
  const resetMap = async () => {
    moveTo(target);
    if (target.kind === 'you') return;
    const position = await locate();
    if (position) flyToPosition(cameraRef.current, position);
  };
  const findMeFound = useCallback((at: LatLon) => flyToPosition(cameraRef.current, at), []);
  const goToYou = async () => {
    setLocating(true);
    setLocationNote(null);
    const position = await locate();
    setLocating(false);
    if (!position) return setLocationNote(FIND_YOUR_LAND.noLocation);
    flyToPosition(cameraRef.current, position);
    closeSearch();
  };
  const goToPlace = (result: PlaceResult) => {
    flyToPlace(cameraRef.current, result, fitPadding());
    closeSearch();
  };

  /**
   * Every editor opens with the sheet at its peek: placing comes first, the cross keeps the map.
   * A saved area's or property's editor fits its shape into the open map, so its corners spread
   * out.
   */
  const begin = (next: Edit | null, fit?: { boundary: PlanZone['boundary'] }) => {
    setEdit(next);
    setMenuId(null);
    setLift(null);
    if (next) setOverMap(null);
    if (next) setUndo(null);
    setError(null);
    setNameError(null);
    if (next) setMessage(null);
    setDetent('peek');
    // The editor opens at its peek, so the zone fits the open map above (or beside) the peek.
    if (fit)
      setFit({
        bounds: polygonBounds(fit.boundary),
        padding: openMapPadding(peekLayout, EDIT_PADDING, safe),
      });
  };
  // Starting to draw or place with only the region to go on (no ground, no fix, no last place):
  // look for the admin once (explaining and asking the first time), so drawing starts near them,
  // not a few states out (owner, 2026-12-08). A fix that comes in late moves the map only if the
  // admin has not moved it by hand meanwhile.
  const lookedForYou = useRef(false);
  const lookForYouOnce = useEffectEvent(() => {
    if (lookedForYou.current || !asksToFindLand(opensOn)) return;
    lookedForYou.current = true;
    void locate().then((at) => at && !movedByHand.current && findMeFound(at));
  });
  const editing = edit !== null;
  useEffect(() => {
    if (editing) lookForYouOnce();
  }, [editing]);
  const editZone = (zone: PlanZone) => begin(zoneEdit(zone, ''), zone);
  const openZone = (id: string) => {
    const zone = plan?.zones.find((a) => a.id === id);
    if (zone) editZone(zone);
  };
  const editProperty = (property?: PlanProperty, loaded = plan) =>
    begin(
      propertyEdit(
        property,
        suggestedPropertyName(club?.name ?? '', loaded?.properties.length ?? 0),
      ),
      property,
    );
  const openProperty = (id: string) => {
    const property = plan?.properties.find((p) => p.id === id);
    if (property) editProperty(property);
  };
  const addStand = () => begin({ kind: 'stand', draft: newStand() });
  /** Brings the fields and what to fix into view. */
  const reveal = () => setDetent((d) => (d === 'peek' ? 'half' : d));
  const fail = (message: string | null) => {
    setError(message);
    if (message) reveal();
  };
  /** A drawing step; a zone's added or moved corner snaps onto its neighbours and property line. */
  const dispatch = (action: DrawAction) => {
    setError(null);
    const step =
      edit?.kind === 'zone' && plan
        ? snapDrawAction(action, zoneSnapTargets(plan.properties, plan.zones, edit.zoneId))
        : action;
    setEdit((e) => (e && e.kind !== 'stand' ? { ...e, draw: drawReducer(e.draw, step) } : e));
  };
  const placeStand = (to: LatLon) =>
    setEdit((e) => (e?.kind === 'stand' ? { ...e, draft: { ...e.draft, ...to } } : e));

  const finish = async (
    noun: string,
    save: () => Promise<void>,
    said: (noun: string) => string = editCopy.saved,
  ) => {
    setBusy(true);
    try {
      // Saved on this phone; it goes to the club in the background (a refusal: refusedHere).
      await save();
      begin(null);
      setMessage(said(noun));
      await reloadPlan();
    } catch (e) {
      fail(saveError(e, noun));
    } finally {
      setBusy(false);
    }
  };
  /**
   * Saves a stand put down somewhere new (or back, by Undo) through the same queued stand edit as
   * Done: on the phone at once, sent when there is signal. Undo is offered after a move.
   */
  const saveMove = async (move: StandMove, undoing: boolean) => {
    const saved = plan?.stands.find((s) => s.id === move.id);
    if (!saved) return;
    setPlacing({ id: move.id, at: move.to });
    setUndo(null);
    setBusy(true);
    try {
      const fields = { name: saved.name, type: saved.type, ...move.to };
      await saveStand(clubId, { standId: move.id, fields });
      setMessage((undoing ? editCopy.undone : editCopy.moved)(move.name));
      if (!undoing) setUndo(move);
      await reloadPlan();
    } catch (e) {
      setMessage(null);
      fail(saveError(e, STAND_NOUN));
    } finally {
      setPlacing(null);
      setBusy(false);
    }
  };
  /** A picked-up stand let go: moved (saved, with Undo), its menu, or still in hand (Move). */
  const letGo = (held: StandLift | null, to: LatLon | null = null) => {
    if (!held) return;
    const drop = dropStand(to ? carryStand(held, to) : held);
    setLift(drop.kind === 'still' ? drop.lift : null);
    if (drop.kind === 'menu') openMenu(drop.id);
    if (drop.kind === 'move') void saveMove(drop.move, false);
  };
  const carry = (to: LatLon) => setLift((held) => held && carryStand(held, to));
  /** Puts a picked-up stand down at `to` (a tap on the map, Put at the cross). */
  const putDown = (to: LatLon) => letGo(lift, to);
  const openMenu = (id: string) => {
    setMenuId(id);
    setMessage(null);
    setError(null);
    setDetent('peek');
  };
  const onMenu = (action: StandMenuAction, saved: PlanStand) => {
    setMenuId(null);
    if (action === 'move') return setLift(liftStand(saved, 'move'));
    begin({ kind: 'stand', draft: standDraft(saved), deleting: action === 'delete' });
    // Edit's fields and Delete's confirm step are in the raised sheet.
    setDetent('half');
  };

  const done = () => {
    if (!edit) return;
    if (edit.kind === 'property') {
      // The shared property rules (its name, acres, line, the club's other properties and its
      // zones), as the club API checks them: a property they refuse is never saved.
      const { propertyId } = edit;
      const checked = checkProperty(
        edit,
        plan?.properties.filter((p) => p.id !== propertyId) ?? [],
        propertyId ? zonesOfProperty(plan?.zones ?? [], plan?.properties ?? [], propertyId) : [],
      );
      if (typeof checked === 'string') return fail(checked);
      return void finish(DRAW_SUBJECTS.property.noun, () =>
        saveProperty(clubId, { propertyId, fields: checked }),
      );
    }
    if (edit.kind === 'zone') {
      // The shared zone rules first (its name, then its shape): a zone they refuse is never saved.
      const { zoneId } = edit;
      const checked = checkZone(edit.name, edit.draw, {
        properties: plan?.properties ?? [],
        zones: plan?.zones ?? [],
        editingId: zoneId,
      });
      if (typeof checked === 'string') return fail(checked);
      return void finish(DRAW_SUBJECTS.zone.noun, () =>
        saveZone(clubId, { zoneId, fields: checked }),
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
    return void finish(STAND_NOUN, () => saveStand(clubId, { standId: edit.draft.id, fields }));
  };

  const onMapPress = (event: NativeSyntheticEvent<{ lngLat: [number, number] }>) => {
    const [lon, lat] = event.nativeEvent.lngLat;
    if (lift?.via === 'move') putDown({ lat, lon });
    else if (menuId) setMenuId(null);
    else if (edit?.kind === 'stand') placeStand({ lat, lon });
    else if (edit)
      dispatch(
        edit.draw.closed ? { type: 'select', index: null } : { type: 'add', at: [lon, lat] },
      );
  };
  const onRegionDidChange = (event: NativeSyntheticEvent<ViewStateChangeEvent>) => {
    setView(cameraViewOf(event.nativeEvent));
  };
  const onRegionWillChange = (event: NativeSyntheticEvent<ViewStateChangeEvent>) => {
    if (event.nativeEvent.userInteraction) movedByHand.current = true;
  };

  // Once the plan is here, opens on what `opening` names, through the menu's own steps.
  const openOn = useEffectEvent((on: EditorOpening, loaded: ClubPlan) => {
    if (on.kind === 'property') {
      const named = loaded.properties.find((p) => p.name === on.name);
      editProperty(named ?? loaded.properties[0], loaded);
    } else if (on.kind === 'stand') addStand();
    else if (on.kind === 'search') setOverMap('search');
    else {
      const zone = loaded.zones.find((a) => a.name === on.name);
      if (zone) editZone(zone);
    }
  });
  useEffect(() => {
    if (!canEdit) return;
    void loadPlan(clubId).then((loaded) => {
      setPlan(loaded);
      if (opening) openOn(opening, loaded);
    });
  }, [canEdit, clubId, loadPlan, opening]);
  // A sync in the background (an edit sent or refused, another phone's edit) reloads the clubs:
  // the plan follows, so what still waits and what the club has show as they are now.
  useEffect(() => {
    if (canEdit) void reloadPlan();
  }, [canEdit, clubs, reloadPlan]);
  // A change the club refused after Done says so in its own note (RefusedEdits), raised into
  // view, instead of what the change said.
  const lastRefusal = Math.max(
    0,
    ...refusedEdits.filter((r) => r.clubId === clubId).map((r) => r.refusedAt),
  );
  const seenRefusal = useRef(lastRefusal);
  useEffect(() => {
    if (lastRefusal > seenRefusal.current) {
      setMessage(null);
      setUndo(null);
      setDetent((d) => (d === 'peek' ? 'half' : d));
    }
    seenRefusal.current = lastRefusal;
  }, [lastRefusal]);

  if (!canEdit) {
    return (
      <View style={[styles.root, styles.refused, { paddingTop: insets.top + spacing.lg }]}>
        <Text style={styles.body}>{editCopy.adminsOnly}</Text>
        <Button variant="outline" label={editCopy.close} onPress={onClose} />
      </View>
    );
  }

  const editingId = edit?.kind === 'stand' ? edit.draft.id : undefined;
  // The stands as drawn: one in hand where it is carried, one put down where it went.
  const stands = standsShown(plan?.stands ?? [], lift ?? placing);
  const menuStand = menuId ? plan?.stands.find((s) => s.id === menuId) : undefined;
  const moving = lift?.via === 'move' ? lift : null;
  const editingZone = edit?.kind === 'zone' ? edit.zoneId : undefined;
  const shownZones = plan?.zones.filter((a) => a.id !== editingZone) ?? [];
  const editingProperty = edit?.kind === 'property' ? (edit.propertyId ?? '') : undefined;
  const shownProperties = plan?.properties.filter((p) => p.id !== editingProperty) ?? [];
  // The properties' and zones' names where they fit (the shared rule, as on the Map tab), clear
  // of the stands and never under the sheet (`sheetCovers`). At rest each opens its property or
  // zone; while editing they are names only.
  const labels =
    frame && plan
      ? mapLabels(
          plan.stands.map((s) => ({ id: s.id, name: s.name, type: s.type, position: s })),
          [...shownZones, ...propertyNamePlaces(shownProperties)],
          frame.view,
          frame.size,
          null,
          sheetCovers(sheet, sheetMap, { x: insets.left, y: mapTop }),
          [],
          0,
          textScale,
        ).zones
      : [];
  const placedNames = splitPropertyNames(labels);
  const zoneName = (id: string) => plan?.zones.find((a) => a.id === id)?.name ?? '';
  const propertyName = (labelId: string) =>
    plan?.properties.find((p) => p.id === propertyOfLabelId(labelId))?.name ?? '';
  const subject: DrawSubject | null =
    edit?.kind === 'property'
      ? DRAW_SUBJECTS.property
      : edit?.kind === 'zone'
        ? DRAW_SUBJECTS.zone
        : null;
  const title = moving
    ? STAND_MOVE.title(moving.name)
    : menuStand
      ? menuStand.name
      : !edit
        ? (club?.name ?? editCopy.title)
        : edit.kind === 'stand'
          ? standEditTitle(edit.draft)
          : drawTitle(subject!);
  const panel: Panel = moving
    ? movePanel({ onPutAtCross: () => atCross && putDown(atCross), canPutAtCross: !!atCross })
    : menuStand
      ? menuPanel({ name: menuStand.name, onAction: (action) => onMenu(action, menuStand) })
      : lift
        ? { status: STAND_MOVE.lifted, actions: null, body: null }
        : !edit
          ? restPanel({
              properties: plan?.properties ?? [],
              zones: plan?.zones ?? [],
              message,
              ...(undo ? { onUndo: () => void saveMove(undoMove(undo), true) } : {}),
              busy,
              refused: <RefusedEdits clubId={clubId} />,
              onMenu: () => setDetent((d) => (d === 'peek' ? 'half' : d)),
              onProperty: openProperty,
              onAddProperty: () => editProperty(),
              onAddStand: addStand,
              onAddZone: () => begin(zoneEdit(undefined, suggestedZoneName(plan?.zones ?? []))),
              onZone: openZone,
            })
          : edit.kind !== 'stand'
            ? shapePanel({
                subject: subject!,
                state: edit.draw,
                dispatch,
                atCross,
                error,
                fields:
                  edit.kind === 'zone' ? (
                    <TextField
                      label={ZONE_NAME_LABEL}
                      value={edit.name}
                      maxLength={PLACE_NAME_MAX}
                      onFocus={() => setDetent('full')}
                      onChangeText={(name) => setEdit({ ...edit, name })}
                    />
                  ) : (
                    <>
                      <TextField
                        label={PROPERTY_NAME_LABEL}
                        value={edit.name}
                        maxLength={PLACE_NAME_MAX}
                        onFocus={() => setDetent('full')}
                        onChangeText={(name) => setEdit({ ...edit, name })}
                      />
                      <TextField
                        label={PROPERTY_ACRES.label}
                        description={PROPERTY_ACRES.hint}
                        value={edit.acres}
                        keyboardType="decimal-pad"
                        onFocus={() => setDetent('full')}
                        onChangeText={(acres) => setEdit({ ...edit, acres })}
                      />
                    </>
                  ),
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
  // A saved stand or zone: its Delete step leads the sheet, so at half it is in view above the
  // how-to and the fields, never under them (the peek, and so the map's budget, is unchanged).
  const deleting = !edit
    ? null
    : edit.kind === 'stand' && edit.draft.id
      ? { id: edit.draft.id, noun: STAND_NOUN, name: edit.draft.name, remove: deleteStand }
      : edit.kind === 'zone' && edit.zoneId
        ? { id: edit.zoneId, noun: DRAW_SUBJECTS.zone.noun, name: edit.name, remove: deleteZone }
        : edit.kind === 'property' && edit.propertyId
          ? {
              id: edit.propertyId,
              noun: DRAW_SUBJECTS.property.noun,
              name: edit.name,
              remove: deleteProperty,
            }
          : null;
  const body = deleting ? (
    <>
      <DeleteStep
        key={deleting.id}
        confirming={edit?.kind === 'stand' && !!edit.deleting}
        noun={deleting.noun}
        name={deleting.name}
        busy={busy}
        onDelete={() =>
          void finish(deleting.noun, () => deleting.remove(clubId, deleting.id), editCopy.deleted)
        }
      />
      {panel.body}
    </>
  ) : (
    panel.body
  );

  return (
    <View
      // Its own fill (where a sliding sheet shows it) in the surfaces' theme, as they are.
      style={[styles.root, { backgroundColor: uiThemes[surfaces.theme].colors.card }]}
      testID="club-map-editor"
      onLayout={(e: LayoutChangeEvent) => setSize(e.nativeEvent.layout)}
    >
      {/* Everything on and over the map draws in its style (its words, marks and cross). */}
      <MapStyleThemeProvider value={drawnIn}>
        {plan ? (
          <Map
            testID="map"
            style={styles.map}
            mapStyle={mapStyle}
            {...MAP_CHROME_OFF}
            {...FLAT_NORTH_UP}
            onRegionWillChange={onRegionWillChange}
            onRegionDidChange={onRegionDidChange}
            onPress={onMapPress}
          >
            <Camera ref={cameraRef} initialViewState={initialViewOf(opensOn, fitPadding())} />
            {/* The club's marks on the ground in the map style's theme (Red light's reds). */}
            <MapGround>
              <ZonesLayer
                id="club-zones"
                zones={shownZones}
                onLight={onLight}
                opacity={overlayOpacity(choices, 'areas')}
              />
              {shownProperties.length ? (
                <PropertyLineLayer id="club-line" shapes={shownProperties.map((p) => p.boundary)} />
              ) : null}
              <ZoneNames
                labels={placedNames.zones}
                {...(edit
                  ? {}
                  : { onPress: openZone, spoken: (id) => editCopy.zoneName(zoneName(id)) })}
              />
              <ZoneNames
                labels={placedNames.properties}
                {...(edit
                  ? {}
                  : {
                      onPress: (id) => openProperty(propertyOfLabelId(id) ?? ''),
                      spoken: (id) => editCopy.propertyName(propertyName(id)),
                    })}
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
                  <ShapeHandle
                    state={edit.draw}
                    frame={frame}
                    dispatch={dispatch}
                    subject={subject!}
                  />
                </>
              ) : null}
              {stands
                .filter((s) => s.id !== editingId)
                .map((s: PlanStand) => (
                  <StandMarker
                    key={s.id}
                    id={s.id}
                    name={s.name}
                    type={s.type}
                    at={s}
                    onPress={() =>
                      edit ? undefined : begin({ kind: 'stand', draft: standDraft(s) })
                    }
                    // At rest only, and never while another stand is in hand or a save is on its way.
                    hold={
                      edit || busy || (lift && lift.id !== s.id)
                        ? undefined
                        : {
                            lifted: lift?.id === s.id,
                            frame,
                            onLift: () => {
                              setMenuId(null);
                              setLift(liftStand(s, 'hold'));
                            },
                            onCarry: carry,
                            onLetGo: (to) => letGo(lift, to),
                            onMenu: () => openMenu(s.id),
                          }
                    }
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
              {/* Where Find me found you (UI review 2026-12-08: the map moved with no dot). */}
              {you ? <YouMarker position={you} accuracy={accuracy} /> : null}
            </MapGround>
          </Map>
        ) : null}

        {/* Everything floating over the map in its style's surfaces' theme, as on the Map tab. */}
        <MapSurfaces>
          {edit || moving ? <Cross at={cross} /> : null}

          {/* At rest: Layers, Find me (the reset) and Search for a place, under the pill. Editing
          hides them, as on the web, but keeps Find me: drawing near you starts there. */}
          {edit || moving ? (
            <FindMeControl
              locate={locate}
              onFound={findMeFound}
              style={[styles.stack, { top: chromeTop, right: insets.right + mapChrome.inset }]}
            />
          ) : (
            <View
              testID="map-chrome-stack"
              pointerEvents="box-none"
              style={[styles.stack, { top: chromeTop, right: insets.right + mapChrome.inset }]}
            >
              <MapControls
                onLayers={() => setOverMap('layers')}
                onReset={() => void resetMap()}
                onFitProperty={
                  ground
                    ? () => cameraRef.current?.fitBounds(ground, { padding: fitPadding() })
                    : undefined
                }
                onSearch={() => setOverMap('search')}
              />
            </View>
          )}

          {searching ? (
            <PlaceSearchPlate
              mode={overMap === 'search' ? 'search' : 'findLand'}
              near={placeSearchNear(
                you,
                view?.center,
                overMap === 'search' ? 'search' : 'findLand',
              )}
              onPick={goToPlace}
              onUseLocation={() => void goToYou()}
              locating={locating}
              locationNote={locationNote}
              onClose={closeSearch}
              style={{
                top: chromeTop,
                left: insets.left + sheet.pillShift + mapChrome.inset,
                right: insets.right + 2 * mapChrome.inset + GROUP_WIDTH,
              }}
            />
          ) : null}

          {legends.length && !edit && !moving ? (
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
              <MapLegend
                legends={legends}
                onToggle={(id) => setOpenLegends((open) => toggleLegend(open, id))}
                onHide={(id) => setHiddenLegends((hidden) => hideLegend(hidden, id))}
              />
            </View>
          ) : null}

          <EditPill
            title={title}
            style={{
              top: mapTop + mapChrome.inset,
              // Beside a side sheet that reaches it, as the Map tab's pill (sheetLayout).
              left: insets.left + sheet.pillShift + mapChrome.inset,
              right: insets.right + mapChrome.inset,
            }}
          >
            {moving ? (
              <PillButton label={EDIT_PILL.cancel} onPress={() => setLift(null)} disabled={busy} />
            ) : menuStand ? (
              <PillButton label={editCopy.close} onPress={() => setMenuId(null)} />
            ) : edit ? (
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
          </EditPill>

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
            {...measured}
            reduceMotion={reduceMotion}
            status={<PanelStatus text={panel.status} />}
            statusSpoken={panel.status}
            actions={<PanelTools>{panel.actions}</PanelTools>}
          >
            {body}
          </DetentSheet>

          <LayersSheet
            visible={overMap === 'layers'}
            choices={choices}
            onChoicesChange={setChoices}
            defaults={CLUB_MAP_LAYER_CHOICES}
            onShowLegend={(id) => {
              setHiddenLegends((hidden) => showLegend(hidden, id));
              setOpenLegends((open) => openLegend(open, id));
              setOverMap(null);
            }}
            hidden={EDITOR_HIDDEN_LAYERS}
            packs={savedMaps}
            clubPacks={basemapPacks}
            progress={NO_PROGRESS}
            onClose={() => setOverMap(null)}
          />
        </MapSurfaces>
      </MapStyleThemeProvider>
    </View>
  );
}

/** The editor starts no downloads: nothing is in progress. */
const NO_PROGRESS: Record<string, number> = {};

/**
 * At rest: the one Add menu (docs/DESIGN.md "Map chrome" 7, as the web's "+ Add"): its button in
 * the peek raises the sheet to the menu, Add stand, Add zone and Add property (until the club has
 * as many as it may); then the club's properties and zones, each opening in its editor; and what
 * the last change did.
 */
function restPanel(props: {
  properties: readonly PlanProperty[];
  zones: readonly PlanZone[];
  message: string | null;
  /** The last stand moved, while Undo is offered (beside the message). */
  onUndo?: () => void;
  busy: boolean;
  /** This club's refused edits (RefusedEdits), above what the last change did. */
  refused: ReactNode;
  onMenu: () => void;
  onProperty: (id: string) => void;
  onAddProperty: () => void;
  onAddStand: () => void;
  onAddZone: () => void;
  onZone: (id: string) => void;
}): Panel {
  const findings = zoneFindings(props.properties, props.zones);
  return {
    status: props.message ?? editCopy.restHow,
    actions: (
      <>
        {props.onUndo ? (
          <Tool
            icon={Undo2}
            label={STAND_MOVE.undo}
            onPress={props.onUndo}
            disabled={props.busy}
            words
          />
        ) : null}
        <Button
          variant="outline"
          icon={Plus}
          label={EDIT_MENU.open.label}
          spoken={EDIT_MENU.open.name}
          onPress={props.onMenu}
        />
      </>
    ),
    body: (
      <>
        {props.refused}
        {props.message ? (
          <Alert variant="success" live>
            {props.message}
          </Alert>
        ) : null}
        <Menu>
          <MenuRow icon={Plus} label={EDIT_MENU.addStand} onPress={props.onAddStand} />
          <MenuRow icon={Plus} label={EDIT_MENU.addZone} onPress={props.onAddZone} />
          {canAddProperty(props.properties.length) ? (
            <MenuRow icon={Pentagon} label={EDIT_MENU.addProperty} onPress={props.onAddProperty} />
          ) : null}
        </Menu>
        {canAddProperty(props.properties.length) ? null : (
          <HowText>{PROPERTY_PROBLEMS.tooMany()}</HowText>
        )}
        {props.properties.length ? (
          <>
            <LabelText text={editCopy.properties} />
            {props.properties.map((property) => (
              <MenuRow
                key={property.id}
                icon={Pencil}
                label={propertyLabel(property)}
                spoken={EDIT_MENU.edit}
                onPress={() => props.onProperty(property.id)}
              />
            ))}
          </>
        ) : null}
        {props.zones.length ? (
          <>
            <LabelText text={editCopy.zones} />
            {props.zones.map((zone) => {
              // A zone saved before the zone rule that breaks it: kept, flagged for the admin.
              const found = findings.get(zone.id);
              return (
                <View key={zone.id}>
                  <MenuRow
                    icon={found ? TriangleAlert : Pencil}
                    label={zone.name}
                    spoken={EDIT_MENU.edit}
                    onPress={() => props.onZone(zone.id)}
                  />
                  {found ? <ProblemText text={fixThisZoneNote(found)} /> : null}
                </View>
              );
            })}
          </>
        ) : null}
      </>
    ),
  };
}

/** A held stand's menu (STAND_MENU_ACTIONS), its name in the peek's line and the pill. */
const MENU_ICONS: Record<StandMenuAction, typeof Plus> = {
  move: Move,
  edit: Pencil,
  delete: Trash2,
};

function menuPanel(props: { name: string; onAction: (action: StandMenuAction) => void }): Panel {
  return {
    status: STAND_MOVE.menu(props.name),
    actions: STAND_MENU_ACTIONS.map((action) => (
      <Tool
        key={action}
        icon={MENU_ICONS[action]}
        label={STAND_MOVE.actions[action]}
        onPress={() => props.onAction(action)}
        words
      />
    )),
    body: null,
  };
}

/** Moving a stand with its menu's Move: drag it, tap the map, or Put at the cross. */
function movePanel(props: { onPutAtCross: () => void; canPutAtCross: boolean }): Panel {
  return {
    status: STAND_MOVE.step,
    actions: (
      <Tool
        icon={Crosshair}
        label={PUT_AT_CROSS}
        disabled={!props.canPutAtCross}
        onPress={props.onPutAtCross}
        words
      />
    ),
    body: <HowText>{STAND_MOVE.how}</HowText>,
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
        words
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
 * A saved stand's or zone's Delete: Delete stand (or zone), then a confirm step that names what
 * goes, Delete it or Keep it (DELETE_CONFIRM, the web's DeleteConfirm words).
 */
function DeleteStep(props: {
  noun: string;
  name: string;
  busy: boolean;
  onDelete: () => void;
  /** Opens at the confirm step (a stand's menu's Delete). */
  confirming?: boolean;
}) {
  const styles = useStyles();
  const [confirming, setConfirming] = useState(props.confirming ?? false);
  const label = DELETE_CONFIRM.action(props.noun);
  const disabled = props.busy ? { disabled: true } : {};
  if (!confirming)
    return (
      <View style={styles.confirmActions}>
        {/* Filled destructive is for the confirm step only (redesign spec 1.2). */}
        <Button
          variant="outline"
          icon={Trash2}
          label={label}
          onPress={() => setConfirming(true)}
          {...disabled}
        />
      </View>
    );
  return (
    <View style={styles.confirm} accessibilityRole="alert">
      <ProblemText text={DELETE_CONFIRM.question(props.noun, props.name)} />
      <View style={styles.confirmActions}>
        <Button
          variant="destructive"
          icon={Trash2}
          label={label}
          onPress={props.onDelete}
          {...disabled}
        />
        <Button
          variant="outline"
          label={DELETE_CONFIRM.keep}
          onPress={() => setConfirming(false)}
          {...disabled}
        />
      </View>
    </View>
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
  /**
   * Its spoken name when it is not the label alone, built from the label so the spoken name
   * always holds what the row shows (WCAG 2.5.3, as on the web): "Edit North 40".
   */
  spoken?: (label: string) => string;
  onPress: () => void;
}) {
  return (
    <Button
      variant="ghost"
      icon={props.icon}
      label={props.label}
      {...(props.spoken ? { spoken: props.spoken(props.label) } : {})}
      onPress={props.onPress}
    />
  );
}

const useStyles = makeUiStyles((ui) => ({
  root: { flex: 1, overflow: 'hidden' },
  refused: { padding: spacing.lg, gap: spacing.md },
  map: { flex: 1 },
  stack: { position: 'absolute' },
  legend: { position: 'absolute' },
  body: { ...uiText('body'), color: ui.colors.foreground },
  menu: { gap: spacing.xs },
  confirm: { gap: spacing.sm },
  confirmActions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
}));
