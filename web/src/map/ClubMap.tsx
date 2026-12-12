// The club plan: the club's own property line, zones and stands, for the admin pages where the
// map is the page (docs/DESIGN.md "The map is the page"). Under it, the ground MapLibre draws
// (engine.ts): the shared style catalog's style for the chosen layers (mapStyle.ts
// `buildMapStyle`: Hunt Hybrid, Hunt Topo or Night Scout and the overlays on, read through our
// tile host, the one host the CSP allows, MAP_TILE_ORIGINS), with the club's own map pack right above its base
// when one is ready, which still shows offline; with neither, a plain ground. An
// `interactive` map pans and zooms (drag, wheel, arrow keys, its own buttons on a desktop, and
// on touch a two-finger pinch anywhere on the map or a double tap on its ground) and goes
// anywhere, so an admin with nothing drawn yet can find the property. It draws only real
// geometry: nothing here is decoration or a sample unless the caller says so. MapLibre is the one
// engine that draws it, flat and tilted to 3D alike: the club's zones and property line are
// layers of the style (clubLayers.ts, the zones' the same as the app's), its stands and names
// markers pinned to their places (ClubMarkers), named by the shared label rule. Flat, the ground
// takes the gestures and moves MapLibre with the view, so an editor's corners drawn over it
// (MapLayer) stay on the picture; tilted, MapLibre takes them. The chrome is HTML and SVG with
// theme-token classes and the shared spec's numbers as attributes (mapChrome), so the CSP needs
// no inline styles. Parts are named by `data-slot` (slots.ts) for tests and the shoot.
import {
  zoneOutline,
  COMPACT_MEDIA,
  EDIT_PADDING,
  mapChrome,
  MAP_STYLE_ATTRIBUTE,
  mapPictures,
  opacity,
  placeMapLabels,
  REDUCED_MOTION_MEDIA,
  sizes,
  space,
  labelBlockHeight,
  STAND_PICKER,
  THEME_ATTRIBUTE,
  uiRadius,
  type PlacedMapLabels,
  type Rect,
  type StandLabelLayout,
  type MapPicture,
  type ThemeName,
  FOOTER_ROW,
  footerLineWidth,
} from '@huntclub/design';
import {
  BASEMAP_LAYERS,
  basemapBySource,
  buildMapStyle,
  APP_LABELS,
  asksToFindLand,
  canTilt,
  chooseMapStyle,
  mapStyleThumb,
  mapStyleIdOf,
  type MapStyleEntry,
  CLUB_MAP_LAYER_CHOICES,
  FIND_YOUR_LAND,
  placeSearchNear,
  hideLegend,
  keepHiddenLegends,
  creditLine,
  creditHasInfo,
  creditWords,
  CREDIT_FIT,
  CREDIT_WORDS,
  estimateCreditWidth,
  fitCredit,
  mapAttribution,
  mapCredits,
  mapPackPath,
  layerInfoLabel,
  layerInfoLines,
  layerPicker,
  LEGEND_WORDS,
  MAP_DATA_WORDS,
  MAP_LAYER_GROUP_LABELS,
  mapLegends,
  mapOpening,
  OPACITY_STEP_LABELS,
  openLegend,
  OPACITY_STEPS,
  OVERLAY_LAYERS,
  OVERLAY_LIMIT_PROMPT,
  overlayOpacity,
  overlaysToMakeRoom,
  placeView,
  polygonRings,
  OVERLAY_LIMIT,
  packBase,
  packStyle,
  resetLayerChoices,
  SEARCH_CONTROL,
  setOverlayOpacity,
  showLegend,
  swapOverlay,
  switchOverlay,
  stylePalette,
  TILE_ZOOM_OFFSET,
  TILT,
  TILT_CONTROL,
  toggleLegend,
  ringsLabelPoint,
  scaleBar,
  STAND_STATUS_LABELS,
  STAND_TYPE_LABELS,
  TAP_SLOP,
  pressEnd,
  pressHeld,
  pressLifted,
  pressMoved,
  pressStart,
  STAND_HOLD_MS,
  type StandPress,
  type BasemapId,
  type Bounds,
  type LayerChoices,
  type MapLayer,
  type OpacityStep,
  type OverlayIconName,
  type OverlayId,
  type OverlayRow,
  type PlaceResult,
  type DrawnOverlayId,
  type MapStyle,
  type StandType,
  type Basemap,
  type CreditId,
  type Polygon,
  type TileServiceId,
  polygonBounds,
  propertyNamePlaces,
  propertyOfLabelId,
  PROPERTY_PICK,
} from '@huntclub/shared';
import { mapStylePicture } from '@huntclub/shared/clubLayers';
import { useLatest } from '@huntclub/shared/useLatest';
import { Button } from '@huntclub/ui/components/button';
import { ButtonGroup, ButtonGroupSeparator } from '@huntclub/ui/components/button-group';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@huntclub/ui/components/empty';
import { Popover, PopoverContent, PopoverTrigger } from '@huntclub/ui/components/popover';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@huntclub/ui/components/sheet';
import { Switch } from '@huntclub/ui/components/switch';
import { Segmented } from '@huntclub/ui/components/segmented';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@huntclub/ui/components/tooltip';
import { PortalTheme } from '@huntclub/ui/lib/portalTheme';
import { focusRing, hudSurface } from '@huntclub/ui/lib/styles';
import { cn } from '@huntclub/ui/lib/utils';
import {
  ChevronLeft,
  Droplets,
  Info,
  Layers,
  LocateFixed,
  MapPinOff,
  Fullscreen,
  Minus,
  Mountain,
  Pentagon,
  Plus,
  MapPin,
  RotateCcw,
  Route,
  Search,
  Spline,
  Trees,
  Users,
  Wind,
  type LucideIcon,
} from 'lucide-react';
import {
  Children,
  createContext,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import type { ClubApi } from '../api/types';
import { STAND_ICON_COMPONENTS, standIcon } from '../components/standIcons';
import { useElementSize, type Size } from '../components/useElementSize';
import { useMediaQuery } from '@huntclub/ui/hooks/use-media-query';
import { useTileHost } from '@huntclub/shared/useTileHost';
import { useColorTheme } from '../theme/useColorTheme';
import { useMapDrawing, useSurfaceTheme } from './basemap';
import { BASEMAP_THUMBS } from './basemapThumbs';
import { withClubLayers, type ClubDrawing } from './clubLayers';
import {
  loadedGround,
  loadGround,
  type GroundCamera,
  type GroundMap,
  type GroundMarker as GroundMarkerHandle,
  type MountGround,
} from './engine';
import { onPackUnreadable, packSource, type ReadyPack } from './packProtocol';
import { haloHtmlText, haloText, mapBox, mapFade } from './classes';
import { MapLegend } from './MapLegend';
import { PlaceSearch } from './PlaceSearch';
import {
  DEFAULT_VIEW,
  fitView,
  LOCATION_ZOOM,
  panView,
  pinchView,
  groundBounds,
  ringsBox,
  viewProjection,
  zoomView,
  type Insets,
  type Pinch,
  type Projection,
  type View,
} from './plan';
import { MAP_SLOTS, slot } from './slots';

export interface PlanStand {
  id: string;
  name: string;
  type: StandType;
  lat: number;
  lon: number;
  active: boolean;
}

export interface PlanZone {
  id: string;
  name: string;
  boundary: { coordinates: unknown };
}

/** A property as the map draws it: its line, and its name and acreage on it. */
export interface PlanProperty {
  id: string;
  name: string;
  boundary: Polygon;
  acreage?: number | undefined;
}

/** What the map says when there is nothing to draw: the EmptyState pattern on a plate. */
export interface MapEmpty {
  /** Default: a map pin crossed out. */
  icon?: LucideIcon;
  title: string;
  line: string;
  action?: ReactNode;
}

/** The map as it is drawn now, for layers drawn over it (the property line editor). */
export interface MapFrame {
  projection: Projection;
  width: number;
  height: number;
  /** The map's own box on the page, for turning a pointer's page position into map px. */
  box: () => DOMRect | undefined;
  /**
   * The cross, in px: the middle of the open map, between the plates over its top and the sheet
   * or bar along its bottom (where the plan fits). Add corner and Put at the cross put things here.
   */
  cross: [number, number];
}

/** Until the box is measured (and in tests): a desktop map's size. */
const FALLBACK_SIZE = { width: 960, height: 640 };
/** Ground kept around everything the plan draws, in px: it fits to its bounds with this padding. */
export const FIT_PADDING = space[12];
const EDGE = FIT_PADDING;
/**
 * While drawing, the plan fits closer to the edges: a corner's whole 48 px target and the
 * chrome's own gap stay inside the open map, and the property is as large as it can be.
 */
export const DRAW_PADDING = EDIT_PADDING;
/**
 * The padding a map at rest fits the property with: on a phone on its side (SHORT_MEDIA) the
 * editors' closer padding, since that map is short; else FIT_PADDING.
 */
export const restPadding = (short: boolean) => (short ? DRAW_PADDING : FIT_PADDING);
/** The scale bar (mapChrome.scale): it shares the footer line with its length and the credit. */
const SCALE = mapChrome.scale;
/**
 * Gaps on the footer line, px: bar to its length, and its length to the credit (past the scale's
 * backing, `mapChrome.footer.gap` clear of it).
 */
const FOOTER_GAP = { label: 6, credit: SCALE.backing.pad + mapChrome.footer.gap };
/**
 * The scale's backing round the bar and its length (mapChrome.scale.backing), px from the
 * footer's baseline: up past the ticks and the length's capitals, down past its descenders.
 */
const SCALE_BACKING = {
  top: Math.max(SCALE.tick, Math.ceil(CREDIT_FIT.px * 0.75)) + SCALE.backing.pad,
  bottom: Math.ceil(CREDIT_FIT.px * 0.25) + SCALE.backing.pad,
};
/** Stand marker and label geometry (mapChrome.labels). */
const LABEL = mapChrome.labels;
/**
 * Where the footer line's baseline sits above the map's bottom (or the sheet's top), in px: the
 * clearance, then room for the text's descenders and its halo.
 */
const FOOTER_BASELINE =
  mapChrome.footer.clearance + Math.ceil(LABEL.text.size * 0.25 + LABEL.text.halo);
/** A stand's box and its type icon (mapChrome.markers: 28 and 16). */
const STAND = mapChrome.markers.stand.size;
/** The selected or lit-up stand's `primary` ring, this far outside its box (spec 1.4). */
const RING_GAP = 2;
const RING_WIDTH = mapChrome.markers.selectedRing;
/** A stand picked up to move is drawn this much larger (mapChrome.markers.lifted). */
export const LIFTED = `scale(${mapChrome.markers.lifted.scale})`;
/** A stand that opens its details is tapped over a 48 px square around the marker. */
const HIT = sizes.minTapTarget;
const ICON = mapChrome.markers.stand.icon;
/** Padding around a zone name's tap target. */
const PLATE_PAD = 8;
/** Arrow keys move the map this many px (ten times that with Shift). */
export const KEY_PAN_PX = 64;
/** One wheel notch (100 px of scroll) zooms this many levels. */
const WHEEL_ZOOM_PER_PX = 1 / 200;
const GESTURES = mapChrome.gestures;

/** From a label's middle to its text's baseline, px (13 px text, centred on its halo). */
const LABEL_BASELINE = LABEL.text.size * 0.35;
/** From one row of a two-line name to the next, px (the labels' line, `labelBlockHeight`). */
const LABEL_LINE = labelBlockHeight(2) - labelBlockHeight(1);
/** No names (a compact map, or nothing drawn yet). */
const NO_LABELS: PlacedMapLabels = { stands: new Map(), zones: new Map(), groups: new Map() };
/** No club map pack under the plan. */
const NO_PACKS: readonly ReadyPack[] = [];
/** A club with no property yet. */
const NO_PROPERTIES: readonly PlanProperty[] = [];
/** The gap between a tapped stand's 48 px target and the picker of the stands close to it. */
const PICKER_GAP = space[1];

/**
 * Which names show and where (docs/DESIGN.md "Map chrome" 8, the app's own rule): stands'
 * names from `labels.minZoom` (13) where they fit, and each zone's name inside its north edge, moved off or
 * hidden from any stand or stand name it would cover, and none on the sheet (`covered`,
 * `sheetCovers`; `placeMapLabels`).
 */
function mapLabels(
  stands: readonly PlanStand[],
  zones: readonly PlanZone[],
  projection: Projection,
  mapWidth: number,
  selected: string | null,
  covered: readonly Rect[] = [],
): PlacedMapLabels {
  const at = (lon: number, lat: number) => {
    const [x, y] = projection.project(lon, lat);
    return { x, y };
  };
  return placeMapLabels(
    stands.map((stand) => ({ id: stand.id, name: stand.name, ...at(stand.lon, stand.lat) })),
    zones.flatMap((zone) => {
      const point = ringsLabelPoint(polygonRings(zone.boundary));
      return point ? [{ id: zone.id, name: zone.name, ...at(...point) }] : [];
    }),
    mapWidth,
    projection.view.zoom,
    selected,
    covered,
  );
}

/** The plan's own fit, and the map size and bounds it was made for. */
interface OwnFit {
  key: string;
  view: View;
}

/**
 * The plan's own fit (fitView into `insets`), made again only when the map's size, what it draws
 * or the `round` (Fit property) changes, never when only the insets do: the sheet rising over
 * the map, or its footer line moving, keeps the view the admin was looking at.
 */
export function fitOnce(
  last: OwnFit | null,
  bounds: Bounds,
  size: Size,
  insets: Insets,
  round = 0,
): OwnFit {
  const key = [...bounds, size.width, size.height, round].join(',');
  if (last?.key === key) return last;
  return { key, view: fitView(bounds, size.width, size.height, insets) };
}

/** A label's middle, px. */
const middle = (r: Rect): [number, number] => [r.x + r.width / 2, r.y + r.height / 2];

/** A pointer's position in the map's own px. */
export const mapPoint = (box: DOMRect | undefined, e: { clientX: number; clientY: number }) =>
  [e.clientX - (box?.left ?? 0), e.clientY - (box?.top ?? 0)] as [number, number];

export function ClubMap(props: {
  /** The club's properties: every line drawn, each named with its acreage. */
  properties?: readonly PlanProperty[];
  /**
   * The property picked (its name tapped on the map, or its row in a list beside it): Fit
   * property fits it alone, and the map fits it when it is picked. Null: all of them.
   */
  selectedPropertyId?: string | null;
  /** A tap on a property's name: picks it (or, on the picked one, none: null). */
  onPropertySelect?: (propertyId: string | null) => void;
  zones: readonly PlanZone[];
  stands: readonly PlanStand[];
  /** What the picture shows, for screen readers (the lists on the page carry the detail). */
  label: string;
  /** Room kept clear for plates floating over the map, in px (or worked out from the map's size). */
  insets?: Partial<Insets> | ((size: Size) => Partial<Insets>);
  /** Hide the stands' name plates and the zones' names (the small maps beside a list). */
  compact?: boolean;
  /** The club's own map packs under the plan, one per property (none: empty). */
  packs?: readonly ReadyPack[];
  /**
   * The layer choices this browser remembers (`useClubBasemap`): the catalog's style for its
   * basemap and overlays under the plan (over the pack, which shows if the hosts cannot be
   * reached). Without it the map draws only the pack on its ground, and its Layers switches last
   * while it is open.
   */
  layers?: LayerChoices | null;
  /** With `layers`: Layers offers the basemaps too, and every change comes here. */
  onLayersChange?: (layers: LayerChoices) => void;
  /** The basemaps with a ready club map pack (their Layers badge reads Offline). */
  savedBasemaps?: readonly BasemapId[];
  /** Pans and zooms, with the map's own controls; with nothing to fit, starts over the lower 48. */
  interactive?: boolean;
  /** A tap on the map's ground (not a drag): where it was, in [lon, lat]. Pins the view. */
  onMapClick?: (at: [number, number]) => void;
  /** Layers drawn over the map, with its projection (the property line editor). */
  overlay?: (frame: MapFrame) => ReactNode;
  /**
   * Room taken along the map's bottom edge by a bar over it, in px (or worked out from the
   * map's size): the scale bar, the credit and the map's controls stay above it.
   */
  footer?: number | ((size: Size) => number);
  /**
   * Beside a side sheet (a phone on its side), how far right the footer line sits, px
   * (`sheetLayout`'s `footer.shift`): its credit is fitted to the room left beside the sheet.
   */
  footerShift?: number;
  className?: string;
  /** Plates floating over the map. */
  children?: ReactNode;
  /** Shown over the ground when there is nothing to draw yet (null: nothing, e.g. still loading). */
  empty?: MapEmpty | null;
  /**
   * With `interactive`, once what it draws has loaded: with no ground to open on, the map asks
   * the admin to find their land (search, or use my location) until it is moved or closed.
   */
  findLand?: boolean;
  /**
   * Makes each stand a button (tap, Enter or Space) that calls this with it, e.g. to open its
   * details. Without it the stands are part of the picture.
   */
  onStandSelect?: (stand: PlanStand) => void;
  /** The stand whose details are open: its marker is drawn as the selected item. */
  selectedStandId?: string | null;
  /**
   * A stand and a zone lit up from elsewhere (their row in a list beside the map): the stand's
   * marker is ringed and its name shows at any zoom; the zone's outline is drawn solid.
   */
  hotStandId?: string | null;
  hotZoneId?: string | null;
  /** The pointer or focus reaching a stand on the map, and leaving it (null). With onStandSelect. */
  onStandHover?: (stand: PlanStand | null) => void;
  /**
   * Club admins at rest, with onStandSelect: a hold on a stand (or a right-click) picks it up to
   * move it, or opens its menu (StandHold, the shared standMove.ts).
   */
  standHold?: StandHold | undefined;
  /** A stand's menu (Move, Edit, Delete), floating beside it; a tap on the map or Esc closes it. */
  standMenu?: StandMenu | null | undefined;
  /** Makes each zone's name a button that calls this with it (an admin edits the zone). */
  onZoneSelect?: (zone: PlanZone) => void;
  /** The pointer or focus reaching a zone's name on the map, and leaving it. With onZoneSelect. */
  onZoneHover?: (zone: PlanZone | null) => void;
  /**
   * Brings a point into the open map once per `key` (what an editor opened): across the middle,
   * halfway between `top` px (a plate's bottom) and the footer. `top` 0 waits for it. With
   * `ifHidden`, only when the point is not in the open map already.
   */
  focus?: { key: string; at: [number, number]; top: number; ifHidden?: boolean } | null;
  /**
   * Fits `bounds` (the property) into the open map once per `key` (an editor opened), within
   * the insets and above the footer, so what is drawn on fills the map. Then `focus` moves the
   * map only if its point is not already in the open map.
   */
  fit?: { key: string; bounds: Bounds } | null;
  /** Editing on the map (docs/DESIGN.md "Map chrome" 7): the icon stack hides. */
  editing?: boolean;
  /** A sheet covers the map (its full detent): the pill, the stack and the footer line hide. */
  covered?: boolean;
  /**
   * What the sheet and its footer line's row take of the map (`sheetCovers`), px: the names give
   * way to it, so none sits on the sheet.
   */
  sheetRects?: readonly Rect[];
  /** The chrome never fades while the map moves (an alert, a quiet mesh, near an overdue time). */
  pinned?: boolean;
  /** A quiet backdrop (web sign-in): the basemap dimmed into the plain ground. */
  backdrop?: boolean;
  /** With `interactive`: Search for a place looks up a street address here (ClubApi.searchAddress). */
  searchAddress?: ClubApi['searchAddress'];
}) {
  const box = useRef<HTMLDivElement>(null);
  const size = useElementSize(box, FALLBACK_SIZE);
  const { width, height } = size;
  const compact = props.compact ?? false;
  const interactive = props.interactive ?? false;
  const footer = (typeof props.footer === 'function' ? props.footer(size) : props.footer) ?? 0;
  // The club's ground (its property lines, else its zones and stands): the map opens fitted to
  // it, and Fit property frames it again, or the property picked alone.
  const properties = props.properties ?? NO_PROPERTIES;
  const lines = useMemo(() => properties.map((p) => p.boundary), [properties]);
  const bounds = groundBounds({ ...props, lines });
  const selectedProperty = properties.find((p) => p.id === props.selectedPropertyId);
  const fitTo = selectedProperty ? polygonBounds(selectedProperty.boundary) : bounds;
  // The layer choices: the page's remembered ones, else this map's own while it is open.
  const [ownLayers, setOwnLayers] = useState<LayerChoices>(CLUB_MAP_LAYER_CHOICES);
  const choices = props.layers ?? ownLayers;
  // The legend chips the admin hid (their X) and opened (folded until then); a layer turned off
  // forgets both.
  const [hiddenLegends, setHiddenLegends] = useState<OverlayId[]>([]);
  const [openLegends, setOpenLegends] = useState<OverlayId[]>([]);
  const setChoices = (next: LayerChoices) => {
    setHiddenLegends((hidden) => keepHiddenLegends(hidden, next));
    setOpenLegends((open) => keepHiddenLegends(open, next));
    (props.onLayersChange ?? setOwnLayers)(next);
  };
  // A map drawing live layers of its own choice shows their legends (not a small map's).
  const legends = props.layers && !compact ? mapLegends(choices, hiddenLegends, openLegends) : [];
  const zones = choices.on.areas ? props.zones : [];
  const stands = choices.on.stands ? props.stands : [];
  // The plan fits clear of the icon stack and above the footer line.
  const given = typeof props.insets === 'function' ? props.insets(size) : props.insets;
  // (While editing the stack hides, and the plan and the cross centre in the whole width.)
  const stackRoom =
    interactive && !props.editing ? mapChrome.stack.button + 2 * mapChrome.inset : 0;
  const footerRoom = footer + FOOTER_ROW;
  const insets: Insets = {
    top: given?.top ?? EDGE,
    right: Math.max(given?.right ?? EDGE, stackRoom),
    left: given?.left ?? EDGE,
    bottom: Math.max(given?.bottom ?? EDGE, footerRoom),
  };
  // Auto-hide (docs/DESIGN.md "Map chrome" 5): moving the map fades the chrome; it comes back
  // once the map has been still a moment, or at once on a tap or when focus reaches it.
  const [moving, setMoving] = useState(false);
  // The Layers popover: a tap on the map or Esc anywhere closes it.
  const [layersOpen, setLayersOpen] = useState(false);
  useEffect(() => {
    if (!layersOpen) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setLayersOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [layersOpen]);
  useEffect(() => {
    if (props.editing || props.covered) setLayersOpen(false);
  }, [props.editing, props.covered]);
  const idle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const moved = () => {
    clearTimeout(idle.current);
    setMoving(true);
    idle.current = setTimeout(() => setMoving(false), mapChrome.autoHide.idleMs);
  };
  const still = () => {
    clearTimeout(idle.current);
    setMoving(false);
  };
  useEffect(() => () => clearTimeout(idle.current), []);
  // The view the admin moved to; until then, the plan's own fit (or the lower 48).
  const [view, setView] = useState<View | null>(null);
  // The plan's own fit, kept while the map's size and what it draws stay the same: a sheet
  // rising over the map (or a panel growing) moves the chrome, never the map (fitOnce).
  const ownFit = useRef<OwnFit | null>(null);
  // Fit property asks for it again, into the open map as it is then.
  const [fitRound, setFitRound] = useState(0);
  // While something is drawn by tapping, the map holds still where it was (what it draws may
  // change, and a plate may resize, but it never refits).
  const pin = Boolean(props.onMapClick);
  const shown = useRef<View | null>(null);
  const held = pin && !view ? shown.current : null;
  const projection = view
    ? viewProjection(view, width, height)
    : held
      ? viewProjection(held, width, height)
      : fitTo
        ? viewProjection(
            (ownFit.current = fitOnce(ownFit.current, fitTo, size, insets, fitRound)).view,
            width,
            height,
          )
        : interactive
          ? viewProjection(DEFAULT_VIEW, width, height)
          : null;
  shown.current = projection?.view ?? null;
  useEffect(() => {
    if (pin && !view && shown.current) setView(shown.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- holds the map still only when drawing by tapping starts, not on each later move
  }, [pin]);
  // A property picked (on the map or in a list beside it): the map fits it at once.
  useEffect(() => {
    if (props.selectedPropertyId) setView(null);
  }, [props.selectedPropertyId]);
  const fitted = useRef<string | null>(null);
  const fit = props.fit;
  // The fit and focus keys last carried out (or found already in view), committed with the view
  // they made: until both match the props the map is about to move (`data-settled`).
  const [done, setDone] = useState<{ fit: string | null; focus: string | null }>({
    fit: null,
    focus: null,
  });
  const markDone = (kind: 'fit' | 'focus', key: string | null) =>
    setDone((d) => (d[kind] === key ? d : { ...d, [kind]: key }));
  useEffect(() => {
    if (!fit) {
      fitted.current = null;
      markDone('fit', null);
      return;
    }
    if (fitted.current === fit.key) return;
    fitted.current = fit.key;
    // Shown at once, so a focus on the same opening starts from it.
    shown.current = fitView(fit.bounds, width, height, insets);
    setView(shown.current);
    markDone('fit', fit.key);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fits once per fit key; a resize or inset change must not refit the map
  }, [fit?.key]);
  const focused = useRef<string | null>(null);
  const focus = props.focus;
  useEffect(() => {
    if (!focus) {
      focused.current = null;
      markDone('focus', null);
      return;
    }
    if (focus.top <= 0 || focused.current === focus.key || !shown.current) return;
    focused.current = focus.key;
    markDone('focus', focus.key);
    const bottom = height - footerRoom;
    const [x, y] = viewProjection(shown.current, width, height).project(...focus.at);
    const open = x >= insets.left && x <= width - insets.right && y >= focus.top && y <= bottom;
    if ((fit || focus.ifHidden) && open) return;
    const centred = { ...shown.current, lon: focus.at[0], lat: focus.at[1] };
    setView(panView(centred, 0, (focus.top + bottom) / 2 - height / 2));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- pans once per focus key (or when the sheet's top moves); a resize must not pan again
  }, [focus?.key, focus?.top]);
  // The view a fit or focus asks for is drawn: it moves in an effect after the render that asked.
  const settled = (!fit || done.fit === fit.key) && (!focus || done.focus === focus.key);
  const frame = (): DOMRect | undefined => box.current?.getBoundingClientRect();
  // The map's theme: the chosen style's own (Night Scout, Red light), else the page's. Its page
  // theme hook stays subscribed, so a page theme change still renders the map again.
  useColorTheme();
  const drawing = useMapDrawing(choices);
  const { theme } = drawing;
  // The surfaces floating over it (the stack, the pill and its card, Layers, a legend, and what
  // they portal out) in the night styles' own theme, else the page's (UI Director, 2026-12-11).
  const surfaces = useSurfaceTheme(choices);
  // 3D (the UI Director's MapLibre brief, item 4): one tap tilts Hunt Hybrid onto the terrain
  // (`TILT`), on a map that pans and zooms with live layers, while nothing is being drawn or
  // moved. Tilted, MapLibre takes the gestures (the club drapes over the terrain, drawn as it is
  // flat); turned back, it eases flat and north up, then hands them back.
  const [threeD, setThreeD] = useState<ThreeD>('off');
  const tiltable =
    interactive &&
    !!props.layers &&
    !props.editing &&
    !props.onMapClick &&
    !props.overlay &&
    canTilt(choices.basemap, theme);
  useEffect(() => {
    if (!tiltable && threeD === 'on') setThreeD('landing');
  }, [tiltable, threeD]);
  const tilted = threeD !== 'off';
  const reduceMotion = useMediaQuery(REDUCED_MOTION_MEDIA);
  // Stands and zone names that open something make the map a group of targets.
  const targets = !!props.onStandSelect || !!props.onZoneSelect;
  const [groundMap, setGroundMap] = useState<GroundMap | null>(null);
  // Where each place is on the map: flat, the view's own projection (MapLibre draws the same);
  // tilted, where MapLibre draws it on the terrain, as the map came to rest.
  const placing =
    projection && tilted && groundMap
      ? { ...projection, project: (lon: number, lat: number) => groundMap.project([lon, lat]) }
      : projection;
  // Every property's name and acreage, placed after the zones' names (it gives way to them).
  const propertyNames = useMemo(() => propertyNamePlaces(properties), [properties]);
  // A compact map shows no names, but its stands close together still share a picker.
  const placed = placing
    ? mapLabels(
        stands,
        [...zones, ...propertyNames],
        placing,
        width,
        props.hotStandId ?? props.selectedStandId ?? null,
        props.sheetRects,
      )
    : NO_LABELS;
  const labels = compact ? { ...NO_LABELS, groups: placed.groups } : placed;
  // Stands close together (`standGroups`): the one tapped, whose group the picker lists.
  const [picking, setPicking] = useState<string | null>(null);
  const pickGroup = picking ? labels.groups.get(picking) : undefined;
  const tapped = pickGroup ? stands.find((s) => s.id === picking) : undefined;
  useEffect(() => {
    if (!picking) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setPicking(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [picking]);
  const menuOpen = !!props.standMenu;
  const closeMenu = useLatest(props.standMenu?.onClose);
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') closeMenu.current?.();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menuOpen, closeMenu]);
  // A pack whose archive cannot be read (packProtocol: a 404, not an archive) is drawn without,
  // and the map says so (PACK_UNREADABLE) rather than failing tile after tile.
  const givenPacks = props.packs ?? NO_PACKS;
  const packPaths = givenPacks.map(mapPackPath).join('|');
  const [unreadablePaths, setUnreadablePaths] = useState<readonly string[]>([]);
  useEffect(
    () =>
      packPaths
        ? onPackUnreadable((path) => {
            if (packPaths.split('|').includes(path))
              setUnreadablePaths((was) => (was.includes(path) ? was : [...was, path]));
          })
        : undefined,
    [packPaths],
  );
  const readable = givenPacks.filter((p) => !unreadablePaths.includes(mapPackPath(p)));
  const packUnreadable = readable.length < givenPacks.length;
  const readableKey = readable.map(mapPackPath).join('|');
  // The ground MapLibre draws: the style and the club over it, made again only when one of them
  // changes (never as the map moves).
  const zoneOpacity = overlayOpacity(choices, 'areas');
  const hotZoneId = props.hotZoneId ?? null;
  const hotZone = zones.find((a) => a.id === hotZoneId);
  const clubKey = JSON.stringify([zones.map((a) => [a.id, a.boundary]), lines, hotZoneId]);
  const ground = useMemo(
    () =>
      groundOf(props.layers ?? null, readable, theme, !!props.backdrop, tilted, {
        zones,
        lines,
        hotZoneId,
        zoneOpacity,
        // The club's own marks in the map style's theme (Night Scout, Red light), as the app's.
        theme,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed by content (readableKey, clubKey) so new arrays with the same places keep the same ground
    [props.layers, readableKey, theme, props.backdrop, tilted, clubKey, zoneOpacity],
  );
  // A light map (Hunt Topo's paper by day) needs the property line's stronger stroke.
  const light = ground.light;
  // The footer's credit: every source drawn now (the layers on, the pack under them, the terrain
  // while tilted), each credited once; the footer fits it (useCreditFit).
  const credits = mapCredits(props.layers ?? null, { pack: ground.packBasemap ?? null, tilted });

  const move = (next: View) => {
    setPicking(null);
    setView(next);
  };
  // Find your land (the shared asksToFindLand, as the app's club map editor asks it): an
  // interactive map with no ground to open on, not yet moved, asks where the land is instead of
  // showing its regional default in silence; Search (the stack's) asks the same at any time.
  const [searching, setSearching] = useState(false);
  const [findClosed, setFindClosed] = useState(false);
  const findLand =
    !!props.findLand &&
    !findClosed &&
    !view &&
    !props.empty &&
    asksToFindLand(mapOpening({ ground: bounds }));
  const searchMode =
    interactive && !props.editing && !props.covered && projection
      ? searching
        ? 'search'
        : findLand
          ? 'findLand'
          : null
      : null;
  const closeSearch = () => {
    setSearching(false);
    setFindClosed(true);
  };
  const goToPlace = (result: PlaceResult) => {
    const to = placeView(result);
    move(
      to.kind === 'bounds'
        ? fitView(to.bounds, width, height, insets)
        : { lon: to.center.lon, lat: to.center.lat, zoom: to.tileZoom },
    );
    closeSearch();
  };
  // Where Find me (or Use my location) last found this browser: its dot stays on the map.
  const [you, setYou] = useState<LocationFix | null>(null);
  const goToYou = (fix: LocationFix) => {
    setYou(fix);
    move({ lon: fix.lon, lat: fix.lat, zoom: LOCATION_ZOOM });
  };
  const youFound = useLocate((fix) => {
    goToYou(fix);
    closeSearch();
  });
  useEffect(() => {
    if (!searchMode) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') closeSearch();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [searchMode]);
  const drag = useRef<{ x: number; y: number; from: View; moved: boolean } | null>(null);
  // The last tap on the ground, for a double tap (where, and when).
  const lastTap = useRef<{ at: [number, number]; time: number } | null>(null);
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!projection || (!interactive && !props.onMapClick)) return;
    if (e.button !== 0 || pinch.current) return;
    setLayersOpen(false);
    setPicking(null);
    props.standMenu?.onClose();
    drag.current = { x: e.clientX, y: e.clientY, from: projection.view, moved: false };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || !interactive) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < TAP_SLOP) return;
    d.moved = true;
    moved();
    move(panView(d.from, dx, dy));
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.moved || !projection) return;
    const at = mapPoint(frame(), e);
    if (props.onMapClick) {
      still();
      return props.onMapClick(projection.unproject(...at));
    }
    // A double tap zooms in a level about it (not while taps draw: two taps are two corners).
    const last = lastTap.current;
    const double =
      interactive &&
      last !== null &&
      e.timeStamp - last.time <= GESTURES.doubleTapMs &&
      Math.hypot(at[0] - last.at[0], at[1] - last.at[1]) <= GESTURES.doubleTapSlop;
    lastTap.current = double ? null : { at, time: e.timeStamp };
    if (!double) return still();
    moved();
    move(zoomView(projection.view, 1, width, height, at));
  };
  // Pinch: every finger down on the map's layers (the ground, a stand, a corner) is followed
  // here, before the layer under it sees it, so a pinch works wherever it starts. While two are
  // down the map zooms about their midpoint, and nothing under them is dragged or tapped.
  const fingers = useRef(new Map<number, [number, number]>());
  const pinch = useRef<{ from: Pinch; start: View } | null>(null);
  // This gesture pinched: until every finger is up and a new one lands, nothing is tapped.
  const pinched = useRef(false);
  const twoFingers = (): Pinch => {
    const [a, b] = [...fingers.current.values()];
    return [a!, b!];
  };
  const onFingerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (fingers.current.size === 0) pinched.current = false;
    if (!interactive || !projection || e.pointerType === 'mouse') return;
    // The chrome takes its own taps; the picture and the layers over it are the map's.
    if (!(e.target as Element).closest(`${slot('ground')}, ${slot('layer')}`)) return;
    fingers.current.set(e.pointerId, mapPoint(frame(), e));
    if (fingers.current.size !== 2) return;
    pinch.current = { from: twoFingers(), start: projection.view };
    pinched.current = true;
    drag.current = null;
    lastTap.current = null;
    setLayersOpen(false);
    e.stopPropagation(); // the second finger selects nothing
  };
  const onFingerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!fingers.current.has(e.pointerId)) return;
    fingers.current.set(e.pointerId, mapPoint(frame(), e));
    const p = pinch.current;
    if (!p) return;
    e.stopPropagation(); // a pinching finger drags no corner or stand
    moved();
    move(pinchView(p.start, width, height, p.from, twoFingers()));
  };
  const onFingerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (!fingers.current.delete(e.pointerId)) return;
    pinch.current = null;
    if (pinched.current) e.stopPropagation(); // lifting from a pinch taps nothing
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (!projection) return;
    const step = e.shiftKey ? KEY_PAN_PX * 10 : KEY_PAN_PX;
    const pans: Record<string, [number, number]> = {
      ArrowLeft: [step, 0],
      ArrowRight: [-step, 0],
      ArrowUp: [0, step],
      ArrowDown: [0, -step],
    };
    const pan = pans[e.key];
    if (pan) move(panView(projection.view, ...pan));
    else if (e.key === '+' || e.key === '=') move(zoomView(projection.view, 1, width, height));
    else if (e.key === '-' || e.key === '_') move(zoomView(projection.view, -1, width, height));
    else return;
    moved();
    e.preventDefault(); // arrows would scroll the page
  };
  // The wheel zooms around the pointer; React's wheel listener is passive, so this one is not.
  const surface = useRef<HTMLDivElement>(null);
  const latest = useLatest({ projection, width, height });
  useEffect(() => {
    const element = surface.current;
    if (!interactive || tilted || !element) return;
    const onWheel = (e: WheelEvent) => {
      const { projection: p, width: w, height: h } = latest.current;
      if (!p) return;
      e.preventDefault();
      const delta = Math.max(-1, Math.min(1, -e.deltaY * WHEEL_ZOOM_PER_PX));
      moved();
      setPicking(null);
      setView(zoomView(p.view, delta, w, h, mapPoint(frame(), e)));
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [interactive, tilted, latest]);

  return (
    // Its own tooltips work wherever the map is drawn (the sign-in page has no shell).
    <TooltipProvider>
      <PortalTheme.Provider value={surfaces.theme}>
        <div
          ref={box}
          data-slot={MAP_SLOTS.map}
          data-moving={(moving && !props.pinned) || undefined}
          data-covered={props.covered || undefined}
          data-light={light || undefined}
          data-interactive={interactive || undefined}
          // Its ground in the style's own background until the tiles arrive (UI review 2026-12-09).
          {...{ [MAP_STYLE_ATTRIBUTE]: drawing.style }}
          // Everything floating over it in the surfaces' theme (its ground sets the map's own).
          {...{ [THEME_ATTRIBUTE]: surfaces.theme }}
          className={cn(
            mapBox,
            // A map that pans and zooms owns every finger on it, on any layer and its chrome: a pinch
            // zooms the map, never the page, and no drag scrolls the page.
            interactive && 'touch-none [&_*]:touch-none',
            props.className,
          )}
          // Focus reaching the chrome (Tab from the map) brings it back.
          onFocus={(e) => {
            if ((e.target as Element) !== surface.current) still();
          }}
          onPointerDownCapture={onFingerDown}
          onPointerMoveCapture={onFingerMove}
          onPointerUpCapture={onFingerUp}
          onPointerCancelCapture={onFingerUp}
          // A stand under a finger that pinched does not open (a click from a key still does).
          onClickCapture={(e) => {
            if (pinched.current && e.detail > 0) e.stopPropagation();
          }}
        >
          {/* The ground: MapLibre's picture of the style and the club (Ground), and the map the
            keys and a screen reader reach. Flat, it takes taps, drags, the wheel and the keys. */}
          <div
            ref={surface}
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
            {...{ [THEME_ATTRIBUTE]: theme }}
            data-zoom={projection?.view.zoom.toFixed(2)}
            data-settled={settled}
            // Where MapLibre draws the property lines and the lit-up zone, px (the shoot measures them).
            data-line={
              !tilted && projection && lines.length
                ? ringsBox(
                    lines.flatMap((line) => polygonRings(line)),
                    projection,
                  )
                : undefined
            }
            data-hot-zone={
              !tilted && projection && hotZone
                ? ringsBox(polygonRings(hotZone.boundary), projection)
                : undefined
            }
            aria-label={
              interactive && !tilted
                ? `${props.label} Arrow keys move the map; plus and minus zoom in and out.`
                : props.label
            }
            {...(tilted
              ? {}
              : interactive
                ? { tabIndex: 0, onKeyDown, onPointerDown, onPointerMove, onPointerUp }
                : props.onMapClick
                  ? { onPointerDown, onPointerUp }
                  : {})}
            onPointerCancel={() => (drag.current = null)}
          >
            {projection ? (
              <Ground
                style={ground.style}
                view={projection.view}
                threeD={threeD}
                motionMs={reduceMotion ? 0 : TILT.durationMs}
                onMoved={setView}
                onLanded={() => setThreeD('off')}
                onMap={setGroundMap}
              />
            ) : null}
          </div>
          {projection ? (
            <MapFooter
              credits={credits}
              tilted={tilted}
              projection={projection}
              width={width}
              shift={props.footerShift ?? 0}
              height={height}
            />
          ) : null}
          {/* Rendered beside the ground (not in it), so a press on a stand never pans the map. */}
          {placing && groundMap ? (
            <ClubMarkers
              map={groundMap}
              projection={placing}
              stands={stands}
              zones={zones}
              labels={labels}
              tilted={tilted}
              onStandSelect={props.onStandSelect}
              onStandHover={props.onStandHover}
              onPick={setPicking}
              selectedId={props.selectedStandId ?? null}
              hotId={props.hotStandId ?? null}
              hold={tilted ? undefined : props.standHold}
              box={frame}
              pinching={() => pinched.current}
              onZoneSelect={props.onZoneSelect}
              onZoneHover={props.onZoneHover}
              properties={propertyNames}
              selectedPropertyId={props.selectedPropertyId ?? null}
              onPropertySelect={props.onPropertySelect}
            />
          ) : null}
          {you && groundMap && placing ? (
            <YouDot
              map={groundMap}
              fix={you}
              metresPerPx={placing.metresPerPx}
              ring={mapPictures[theme].youRing}
            />
          ) : null}
          {projection && props.onStandSelect && pickGroup && tapped && !tilted ? (
            <StandPicker
              stands={pickGroup.flatMap((id) => stands.filter((s) => s.id === id))}
              at={projection.project(tapped.lon, tapped.lat)}
              width={width}
              height={height}
              bottom={footer}
              onSelect={(stand) => {
                setPicking(null);
                props.onStandSelect!(stand);
              }}
            />
          ) : null}
          {projection && props.standMenu && !tilted
            ? (() => {
                const { id, label, children } = props.standMenu;
                const at = stands.find((s) => s.id === id);
                return at ? (
                  <FloatBeside
                    slot={MAP_SLOTS.standMenu}
                    label={label}
                    at={projection.project(at.lon, at.lat)}
                    width={width}
                    height={height}
                    bottom={footer}
                  >
                    {children}
                  </FloatBeside>
                ) : null;
              })()
            : null}
          {projection && props.overlay ? (
            <GroundTheme.Provider value={theme}>
              {props.overlay({
                projection,
                width,
                height,
                box: frame,
                cross: [
                  (insets.left + width - insets.right) / 2,
                  (insets.top + height - insets.bottom) / 2,
                ],
              })}
            </GroundTheme.Provider>
          ) : null}
          {props.children}
          {interactive && projection && !props.editing ? (
            <MapControls
              layers={choices}
              onLayersChange={setChoices}
              pickBasemap={!!props.layers && !!props.onLayersChange}
              savedBasemaps={props.savedBasemaps ?? []}
              pack={ground.packBasemap}
              theme={surfaces.pictures}
              onZoom={(delta) => move(zoomView(projection.view, delta, width, height))}
              onFit={
                bounds
                  ? () => {
                      setFitRound((n) => n + 1);
                      setView(null);
                    }
                  : undefined
              }
              onLocate={goToYou}
              onSearch={() => {
                setLayersOpen(false);
                setSearching(true);
              }}
              tilt={
                tiltable
                  ? {
                      on: threeD === 'on',
                      onToggle: () => setThreeD((now) => (now === 'on' ? 'landing' : 'on')),
                    }
                  : undefined
              }
              packUnreadable={packUnreadable}
              open={layersOpen}
              onOpenChange={setLayersOpen}
              onShowLegend={(id) => {
                setHiddenLegends((hidden) => showLegend(hidden, id));
                setOpenLegends((open) => openLegend(open, id));
                setLayersOpen(false);
              }}
            />
          ) : null}
          {legends.length ? (
            <MapLegend
              legends={legends}
              picture={drawing.picture}
              onToggle={(id) => setOpenLegends((open) => toggleLegend(open, id))}
              onHide={(id) => setHiddenLegends((hidden) => hideLegend(hidden, id))}
            />
          ) : null}
          {/* After the plates, so its heading follows the page's own in the outline. */}
          {bounds || !props.empty ? null : <MapEmptyPlate {...props.empty} />}
          {searchMode ? (
            <PlaceSearch
              mode={searchMode}
              {...(props.searchAddress ? { geocode: props.searchAddress } : {})}
              near={placeSearchNear(null, projection?.view, searchMode)}
              onPick={goToPlace}
              onUseLocation={canLocate() ? youFound.locate : null}
              locating={youFound.locating === 'busy'}
              locationNote={youFound.locating === 'failed' ? FIND_YOUR_LAND.noLocation : null}
              onClose={closeSearch}
            />
          ) : null}
        </div>
      </PortalTheme.Provider>
    </TooltipProvider>
  );
}

/** Whether this browser can find where it is (none in tests or with location turned off). */
const canLocate = () => typeof navigator !== 'undefined' && 'geolocation' in navigator;

/** Where this browser found it is: the point and how far off it may be, in metres. */
export interface LocationFix {
  lon: number;
  lat: number;
  accuracy: number;
}

/**
 * Asks this browser once where it is (Find me, and Find your land's Use my location): the
 * admin's own location, used on this map only and never sent.
 */
function useLocate(onLocate: (fix: LocationFix) => void) {
  const [locating, setLocating] = useState<'idle' | 'busy' | 'failed'>('idle');
  const locate = () => {
    setLocating('busy');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating('idle');
        const { longitude: lon, latitude: lat, accuracy } = position.coords;
        onLocate({ lon, lat, accuracy });
      },
      () => setLocating('failed'),
      { maximumAge: 60_000, timeout: 15_000 },
    );
  };
  return { locating, locate };
}

const { you: YOU_DOT } = mapChrome.markers;

/**
 * Where Find me found you (UI review 2026-12-08: the map moved but showed no one there): the
 * orange dot in its `ring` (the map style's `MapPicture.youRing`, white in the field themes, so
 * it reads apart from orange contours: UI review 2026-12-09), as the app draws you, inside a ring
 * as wide as the fix may be off, drawn to the map's scale (never inside the dot's halo) with a
 * 1 px edge. Tokens only; a picture for the eye (Find me's button is what a screen reader reaches).
 */
function YouDot(props: { map: GroundMap; fix: LocationFix; metresPerPx: number; ring: string }) {
  const { dot, border, halo, accuracy } = YOU_DOT;
  const ring = Math.max(dot / 2 + halo, (props.fix.accuracy || 0) / props.metresPerPx);
  return (
    <GroundMarker map={props.map} at={[props.fix.lon, props.fix.lat]} hidden>
      <g data-slot={MAP_SLOTS.you} data-accuracy={Math.round(props.fix.accuracy)}>
        <circle
          data-slot={MAP_SLOTS.youAccuracyCasing}
          r={ring.toFixed(1)}
          fill="none"
          stroke={props.ring}
          strokeWidth={accuracy.casing}
        />
        <circle
          data-slot={MAP_SLOTS.youAccuracy}
          r={ring.toFixed(1)}
          className="fill-primary stroke-primary"
          fillOpacity={accuracy.fill}
          strokeOpacity={accuracy.edge}
          strokeWidth={accuracy.width}
        />
        <circle
          data-slot={MAP_SLOTS.youDot}
          r={dot / 2}
          className="fill-primary"
          stroke={props.ring}
          strokeWidth={border}
        />
      </g>
    </GroundMarker>
  );
}

/** A cell of the right edge's icon group: an icon button named by its tooltip (on its left). */
function ControlCell(props: {
  label: string;
  /** Its icon, or a short word in its place (3D). */
  icon: LucideIcon | string;
  onClick?: () => void;
  busy?: boolean;
  /** A toggle: on (aria-pressed), drawn in the pressed accent. */
  pressed?: boolean;
  className?: string;
  /** Wraps the button (a Popover trigger) inside the tooltip's trigger. */
  wrap?: (button: ReactNode) => ReactNode;
}) {
  const button = (
    <Button
      variant="ghost"
      size="icon"
      aria-label={props.label}
      aria-busy={props.busy || undefined}
      aria-pressed={props.pressed}
      onClick={props.onClick}
      className={cn(
        'size-(--map-chrome-icon-cell) rounded-none bg-transparent aria-expanded:bg-accent aria-pressed:bg-primary aria-pressed:text-primary-foreground aria-pressed:hover:bg-primary/90',
        props.className,
      )}
    >
      {typeof props.icon === 'string' ? (
        <span aria-hidden className="text-small font-bold tracking-tight">
          {props.icon}
        </span>
      ) : (
        <props.icon aria-hidden />
      )}
    </Button>
  );
  return (
    <Tooltip>
      <TooltipTrigger asChild>{props.wrap ? props.wrap(button) : button}</TooltipTrigger>
      <TooltipContent side="left">{props.label}</TooltipContent>
    </Tooltip>
  );
}

/**
 * The map's own controls (redesign spec 6.4, 6.5): one joined HUD icon group at the right edge,
 * its cells 48 px square everywhere (`mapChrome.iconGroup`), each cell named by its tooltip.
 * Layers opens beside it (a popover to its left; a short sheet on an upright phone): the shared
 * layer picker (LayersPanel) and Fit property. Then, on a desktop, zoom in
 * and out (touch zooms with the fingers); then Find me (the admin's own location, used here only
 * and never sent). Search for a place (PlaceSearch) sits under Layers, and under it on Hunt
 * Hybrid 3D, which tilts the map onto the terrain and back with one tap.
 */
function MapControls(
  props: LayersProps & {
    onZoom: (delta: number) => void;
    onLocate: (fix: LocationFix) => void;
    /** Search for a place (PlaceSearch). */
    onSearch: () => void;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** 3D, where the basemap can tilt (Hunt Hybrid): on, and the tap that turns it on or off. */
    tilt?: { on: boolean; onToggle: () => void } | undefined;
    /** The club's map pack could not be read: say so under the stack. */
    packUnreadable: boolean;
  },
) {
  // A popover from the tablet width up (and on a phone on its side, where a bottom sheet would
  // cover the short map); a short bottom sheet on an upright phone.
  const wide = !useMediaQuery(COMPACT_MEDIA);
  const { locating, locate } = useLocate(props.onLocate);
  const layers = <LayersPanel {...props} />;
  return (
    <div
      data-slot={MAP_SLOTS.controls}
      className={cn(
        'absolute top-(--map-chrome-inset) right-(--map-chrome-inset) z-2 flex flex-col items-end gap-2',
        mapFade,
      )}
    >
      <ButtonGroup orientation="vertical" surface="hud" aria-label="Map controls">
        {wide ? (
          <Popover open={props.open} onOpenChange={props.onOpenChange}>
            <ControlCell
              label="Layers"
              icon={Layers}
              wrap={(button) => <PopoverTrigger asChild>{button}</PopoverTrigger>}
            />
            <PopoverContent
              side="left"
              align="start"
              sideOffset={mapChrome.inset}
              data-slot={MAP_SLOTS.layers}
              aria-label="Map layers"
              className={LAYERS_POPOVER}
            >
              {layers}
            </PopoverContent>
          </Popover>
        ) : (
          <ControlCell
            label="Layers"
            icon={Layers}
            onClick={() => props.onOpenChange(!props.open)}
          />
        )}
        <ButtonGroupSeparator orientation="horizontal" />
        <ControlCell label={SEARCH_CONTROL} icon={Search} onClick={props.onSearch} />
        {props.tilt ? (
          <>
            <ButtonGroupSeparator orientation="horizontal" />
            <ControlCell
              label={TILT_CONTROL}
              icon="3D"
              pressed={props.tilt.on}
              onClick={props.tilt.onToggle}
            />
          </>
        ) : null}
        <ButtonGroupSeparator orientation="horizontal" className="max-lg:hidden" />
        <ControlCell
          label="Zoom in"
          icon={Plus}
          onClick={() => props.onZoom(1)}
          className="max-lg:hidden"
        />
        <ButtonGroupSeparator orientation="horizontal" className="max-lg:hidden" />
        <ControlCell
          label="Zoom out"
          icon={Minus}
          onClick={() => props.onZoom(-1)}
          className="max-lg:hidden"
        />
        {props.onFit ? (
          <>
            <ButtonGroupSeparator orientation="horizontal" />
            <ControlCell
              label={APP_LABELS.fitProperty}
              icon={Fullscreen}
              onClick={() => {
                props.onFit!();
                props.onOpenChange(false);
              }}
            />
          </>
        ) : null}
        {canLocate() ? (
          <>
            <ButtonGroupSeparator orientation="horizontal" />
            <ControlCell
              label={APP_LABELS.findMe}
              icon={LocateFixed}
              busy={locating === 'busy'}
              onClick={locate}
            />
          </>
        ) : null}
      </ButtonGroup>
      {locating === 'failed' ? (
        <MapNote slot="locateNote">
          Location is off for this site. Turn it on in the browser, or move the map by hand.
        </MapNote>
      ) : null}
      {props.packUnreadable ? <MapNote slot="packNote">{PACK_UNREADABLE}</MapNote> : null}
      {wide ? null : (
        <Sheet open={props.open} onOpenChange={props.onOpenChange}>
          <SheetContent side="bottom" data-slot={MAP_SLOTS.layers} className={LAYERS_SHEET}>
            <SheetHeader className="pb-0">
              <SheetTitle>Map layers</SheetTitle>
            </SheetHeader>
            <div className="px-4 pb-4">{layers}</div>
          </SheetContent>
        </Sheet>
      )}
    </div>
  );
}

/**
 * The Layers popover (tablets, desktops, a phone on its side): 360 wide so no label or source
 * line wraps, as tall as what it holds up to three quarters of the window, scrolling inside
 * (UAT 2026-12-05: 300 wide and the window's whole height at 1280).
 */
export const LAYERS_POPOVER =
  'max-h-[min(var(--radix-popover-content-available-height),75dvh)] w-[min(22.5rem,var(--radix-popover-content-available-width))] overflow-y-auto';

/** What the map says when the club's map pack cannot be read (missing, or not an archive). */
export const PACK_UNREADABLE = "Couldn't load the club's map pack, so the map shows without it.";

/** A short status line under the icon stack (Find me's, the map pack's), on the HUD surface. */
function MapNote(props: { slot: 'locateNote' | 'packNote'; children: ReactNode }) {
  return (
    <p
      data-slot={MAP_SLOTS[props.slot]}
      role="status"
      className={cn(
        'm-0 w-[min(16rem,calc(100vw-4*var(--map-chrome-inset)))] rounded-lg px-3 py-2 text-small text-foreground',
        hudSurface,
      )}
    >
      {props.children}
    </p>
  );
}

/**
 * The Layers sheet on an upright phone: always its full height (the kit's 88%), so opening a
 * layer's Info and going back never moves it (UAT 2026-12-05, iPhone 15). Its header (the title
 * and Close) stays put while the rows scroll.
 */
export const LAYERS_SHEET = 'h-[88dvh]';

/**
 * Keyboard focus on a basemap thumbnail: a 2 px `--foreground` outline outside the selected
 * ring's room (2 offset + 2 ring), not the orange `--ring`, which beside the `--primary` ring
 * would read as a second selection (UAT 2026-12-04).
 */
export const BASEMAP_FOCUS =
  'peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-foreground';

/**
 * The basemap thumbnails' grid: three equal columns that shrink with the popover or the sheet
 * (never wider than it, so nothing clips at 1280: UI Director, 2026-12-06), each thumbnail the
 * shared `basemapThumb` width at most (96 x 64, as the app's), a gap for the selected ring.
 */
export const BASEMAP_GRID = 'grid grid-cols-3 gap-x-3 gap-y-3 p-1';

/** The Back button's name on a layer's Info page. */
export const BACK_TO_LAYERS = 'Back to map layers';

/** The button that puts the catalog's defaults back. */
export const RESET_LAYERS = 'Reset to default';

/** The catalog's overlay icon names, as components (the stands' is the shared glyph). */
const LAYER_ICONS: Record<OverlayIconName, LucideIcon> = {
  ...STAND_ICON_COMPONENTS,
  Pentagon,
  Users,
  Wind,
  Trees,
  Route,
  Droplets,
  Spline,
  Mountain,
  MapPin,
};

/**
/** What the Layers panel works with: the choices, where the map is, and what is saved. */
interface LayersProps {
  layers: LayerChoices;
  onLayersChange: (layers: LayerChoices) => void;
  /** Offer the basemaps (a map drawing live tiles of its own choice). */
  pickBasemap: boolean;
  /** The basemaps (and, one day, the cached overlays) the club's packs hold: their badge reads Offline. */
  savedBasemaps: readonly TileServiceId[];
  /** The basemap of the club's pack drawn under the layers, credited under Map data. */
  pack: Basemap | undefined;
  /**
   * The theme the thumbnails show each style as it draws in (`mapStyleThumb`): the page's, or red
   * light's on its own surfaces (`surfacePictureTheme`).
   */
  theme: ThemeName;
  onFit?: (() => void) | undefined;
  /** Puts an overlay's legend chip back on the map (its row's Legend button) and closes Layers. */
  onShowLegend: (id: OverlayId) => void;
}

/**
 * A style's picture: a still render of it in `theme` (the shared `mapStyleThumb`, drawn by
 * scripts/basemap-thumbs.ts), bundled so it shows with no signal.
 */
function StyleThumb(props: { style: MapStyleEntry; theme: ThemeName }) {
  const src = BASEMAP_THUMBS[mapStyleThumb(props.style, props.theme)];
  return src ? <img src={src} alt="" className="block size-full object-cover" /> : null;
}

/** The opacity steps (Low, Medium, Full) as a layer row's Segmented options. */
const OPACITY_OPTIONS = OPACITY_STEPS.map((step) => ({
  value: step,
  label: OPACITY_STEP_LABELS[step],
}));

/**
 * An overlay's row, at least 48 tall: icon, label (16, the row's whole width so it never wraps
 * for a badge) over its second line, the badge beside its source line (13, muted); Info (its own
 * 48 target) and the Switch, as the app's row is. The label is the switch's (the whole row but
 * Info toggles). On, with an opacity, Low, Medium, Full show under it across the row's whole
 * width, with Legend on its own line under them for a layer with one (never beside, where it
 * squeezed the steps: UAT 2026-12-11), as the app's row is laid out. A layer the web cannot draw is greyed with "Available in the app", never hidden.
 */
function LayerRow(props: {
  row: OverlayRow;
  onChange: (on: boolean) => void;
  onOpacity: (step: OpacityStep) => void;
  onInfo: () => void;
  onLegend: () => void;
}) {
  const { layer, on, unavailable } = props.row;
  const id = useId();
  const Icon = LAYER_ICONS[layer.icon];
  const disabled = unavailable !== null;
  return (
    <div data-slot={MAP_SLOTS.layerRow} className="grid border-t border-border">
      <div className="flex min-h-list-row items-center gap-1">
        <label
          htmlFor={id}
          className={cn(
            'flex min-h-12 min-w-0 flex-1 cursor-pointer items-center gap-3',
            disabled && 'cursor-default',
          )}
        >
          <Icon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
          <span className="grid min-w-0 flex-1">
            <span className={cn('text-body', disabled && 'text-muted-foreground')}>
              {layer.label}
            </span>
            <span
              data-slot={MAP_SLOTS.layerSecondLine}
              id={`${id}-line`}
              className="min-w-0 text-small text-muted-foreground"
            >
              {unavailable ?? layer.sourceLine}
            </span>
          </span>
        </label>
        <Button
          variant="ghost"
          size="icon"
          className="size-12"
          aria-label={layerInfoLabel(layer)}
          data-info={layer.id}
          onClick={props.onInfo}
        >
          <Info aria-hidden />
        </Button>
        <Switch
          id={id}
          data-switch={layer.id}
          aria-label={layer.label}
          aria-describedby={`${id}-line`}
          checked={on}
          disabled={disabled}
          onCheckedChange={props.onChange}
        />
      </div>
      {props.row.opacity || props.row.legend ? (
        <div data-slot={MAP_SLOTS.layerExpanded} className="grid justify-items-stretch gap-2 pb-2">
          {props.row.opacity ? (
            <Segmented
              aria-label={`${layer.label} opacity`}
              value={props.row.opacity}
              options={OPACITY_OPTIONS}
              onValueChange={props.onOpacity}
              className="w-full min-w-0"
            />
          ) : null}
          {props.row.legend ? (
            <>
              <Button
                variant="ghost"
                className="h-12 justify-self-start"
                aria-describedby={`${id}-legend`}
                data-legend-button={layer.id}
                onClick={props.onLegend}
              >
                {LEGEND_WORDS.show}
              </Button>
              <span id={`${id}-legend`} hidden>
                {LEGEND_WORDS.showHint(layer.label)}
              </span>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/**
 * "Turn one off" (shared OVERLAY_LIMIT_PROMPT, as the app's sheet asks it): turning on one raster
 * overlay too many lists those on, one 48 px button each; Keep as is changes nothing.
 */
function MakeRoom(props: {
  on: OverlayId;
  off: readonly DrawnOverlayId[];
  onPick: (off: DrawnOverlayId) => void;
  onCancel: () => void;
}) {
  const first = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  useEffect(() => first.current?.focus(), []);
  return (
    <div role="group" aria-labelledby={titleId} className="grid gap-3">
      <h3 id={titleId} className="m-0 text-label">
        {OVERLAY_LIMIT_PROMPT.title}
      </h3>
      <p className="m-0 text-body text-muted-foreground">
        {OVERLAY_LIMIT_PROMPT.body(OVERLAY_LAYERS[props.on].label)}
      </p>
      <div className="grid">
        {props.off.map((id, i) => {
          const layer = OVERLAY_LAYERS[id];
          const Icon = LAYER_ICONS[layer.icon];
          return (
            <Button
              key={id}
              ref={i === 0 ? first : undefined}
              variant="ghost"
              className="h-auto min-h-list-row justify-start gap-3 border-t border-border px-0 text-left"
              aria-label={OVERLAY_LIMIT_PROMPT.turnOff(layer.label)}
              onClick={() => props.onPick(id)}
            >
              <Icon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
              <span className="grid">
                <span className="text-body">{layer.label}</span>
                <span className="text-small text-muted-foreground">{layer.sourceLine}</span>
              </span>
            </Button>
          );
        })}
      </div>
      <Button variant="outline" className="h-12" onClick={props.onCancel}>
        {OVERLAY_LIMIT_PROMPT.cancel}
      </Button>
    </div>
  );
}

/** A layer's Info page: the catalog's words, the same as the app's, with Back to the layers. */
function LayerInfo(props: { layer: MapLayer; onBack: () => void }) {
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => back.current?.focus(), []);
  return (
    <div role="group" aria-label={layerInfoLabel(props.layer)} className="grid gap-3">
      <div className="flex items-center gap-2">
        <Button
          ref={back}
          variant="ghost"
          size="icon"
          className="size-12"
          aria-label={BACK_TO_LAYERS}
          onClick={props.onBack}
        >
          <ChevronLeft aria-hidden />
        </Button>
        <h3 className="m-0 text-label">{props.layer.label}</h3>
      </div>
      <dl className="m-0 grid gap-3">
        {layerInfoLines(props.layer).map((line) => (
          <div key={line.term} className="grid gap-1">
            <dt className="text-label">{line.term}</dt>
            <dd className="m-0 text-body text-muted-foreground">{line.text}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/**
 * What Layers holds (docs/research/map-layers-2026-12-05.md "Layer picker spec"), drawn from the
 * shared picker model (`layerPicker`), as the app's Layers sheet is: the Basemap group's 72 x 48
 * real-tile thumbnails (the selected one ringed in `primary`, its focus apart from that ring:
 * BASEMAP_FOCUS, and focus lands on it when Layers opens); Recent chips (the last overlays turned
 * on) and Reset to default, at the top of the overlays; each other group's rows; Fit property; then the Map data line of the layers that are on. Info
 * opens a page with the layer's catalog words.
 */
function LayersPanel(props: LayersProps) {
  const name = useId();
  const [info, setInfo] = useState<MapLayer | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const c = props.layers;
  const set = props.onLayersChange;
  const { missing } = useTileHost();
  const picker = layerPicker(c, {
    surface: 'web',
    saved: (service) => props.savedBasemaps.includes(service),
    missing,
    defaults: CLUB_MAP_LAYER_CHOICES,
  });
  // The overlay waiting to go on while the admin picks one to turn off (OVERLAY_LIMIT).
  const [making, setMaking] = useState<{ on: OverlayId; off: DrawnOverlayId[] } | null>(null);
  const toggle = (id: OverlayId, on: boolean) => {
    const off = on ? overlaysToMakeRoom(c, id, OVERLAY_LIMIT) : [];
    if (off.length) setMaking({ on: id, off });
    else set(switchOverlay(c, id, on));
  };
  if (making) {
    const done = () => {
      setMaking(null);
      // Focus goes back to the switch that asked.
      requestAnimationFrame(() =>
        panel.current?.querySelector<HTMLElement>(`[data-switch="${making.on}"]`)?.focus(),
      );
    };
    return (
      <MakeRoom
        on={making.on}
        off={making.off}
        onPick={(off) => {
          set(swapOverlay(c, off, making.on));
          done();
        }}
        onCancel={done}
      />
    );
  }
  if (info) {
    return (
      <LayerInfo
        layer={info}
        onBack={() => {
          setInfo(null);
          // Focus goes back to the Info button that opened the page.
          requestAnimationFrame(() =>
            panel.current?.querySelector<HTMLElement>(`[data-info="${info.id}"]`)?.focus(),
          );
        }}
      />
    );
  }
  return (
    <div ref={panel} role="group" aria-label="Map layers" className="grid gap-3">
      {props.pickBasemap ? (
        <fieldset className="m-0 grid gap-2 border-0 p-0">
          <legend className="mb-2 p-0 text-label text-muted-foreground">
            {MAP_LAYER_GROUP_LABELS.basemap}
          </legend>
          {/* Three to a row, each column a thumbnail's width at most (BASEMAP_GRID), so the row
              always fits the popover and the phone's sheet; more choices wrap to a new row. */}
          <div data-slot={MAP_SLOTS.basemapGrid} className={BASEMAP_GRID}>
            {picker.basemaps.map(({ style, selected }) => (
              <label
                key={style.id}
                className="grid min-w-0 cursor-pointer content-start justify-items-start gap-1.5 text-small font-medium text-muted-foreground has-checked:text-foreground"
              >
                <input
                  type="radio"
                  name={name}
                  value={style.id}
                  checked={selected}
                  aria-label={style.label}
                  onChange={() => set(chooseMapStyle(c, style.id))}
                  className="peer sr-only"
                />
                <span
                  data-slot={MAP_SLOTS.basemapThumb}
                  // Behind its picture while it loads: the ground of the style it shows.
                  {...{
                    [MAP_STYLE_ATTRIBUTE]: mapStyleIdOf(chooseMapStyle(c, style.id), props.theme),
                  }}
                  className={cn(
                    'block aspect-3/2 w-full max-w-basemap-thumb-width overflow-hidden rounded-md border border-border bg-(--map-style-ground) peer-checked:ring-2 peer-checked:ring-primary peer-checked:ring-offset-2 peer-checked:ring-offset-popover',
                    BASEMAP_FOCUS,
                  )}
                >
                  <StyleThumb style={style} theme={props.theme} />
                </span>
                {style.label}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
      {picker.recent.length || picker.canReset ? (
        <div className="flex flex-wrap items-center gap-2">
          {picker.recent.map((row) => (
            <Button
              key={row.layer.id}
              variant="outline"
              className="h-12 rounded-full aria-pressed:border-foreground aria-pressed:bg-accent"
              aria-pressed={row.on}
              aria-label={`Recent: ${row.layer.label}`}
              onClick={() => toggle(row.layer.id, !row.on)}
            >
              {row.layer.label}
            </Button>
          ))}
          {picker.canReset ? (
            <Button
              variant="ghost"
              className="h-12"
              onClick={() => set(resetLayerChoices(c, CLUB_MAP_LAYER_CHOICES))}
            >
              <RotateCcw aria-hidden />
              {RESET_LAYERS}
            </Button>
          ) : null}
        </div>
      ) : null}
      {picker.groups.map((group) => (
        <section key={group.id} aria-labelledby={`${name}-${group.id}`} className="grid">
          <h3 id={`${name}-${group.id}`} className="m-0 pb-1 text-label text-muted-foreground">
            {group.label}
          </h3>
          {group.rows.map((row) => (
            <LayerRow
              key={row.layer.id}
              row={row}
              onChange={(on) => toggle(row.layer.id, on)}
              onOpacity={(step) => set(setOverlayOpacity(c, row.layer.id, step))}
              onInfo={() => setInfo(row.layer)}
              onLegend={() => props.onShowLegend(row.layer.id)}
            />
          ))}
        </section>
      ))}
      <MapData choices={c} pack={props.pack} />
    </div>
  );
}

/**
 * The Map data line: the credit of the layers on and the club's pack under them, and Show full
 * credits (a 48 px target) for their whole credit under it, as the app's sheet has it. The phone's
 * footer shows the short form of the same credit; every part it leaves out is here.
 */
function MapData(props: { choices: LayerChoices; pack: Basemap | undefined }) {
  const [full, setFull] = useState(false);
  const id = useId();
  return (
    <div data-slot={MAP_SLOTS.mapData} className="grid justify-items-start text-small">
      <p className="m-0 text-muted-foreground">
        {MAP_DATA_WORDS.label}:{' '}
        {creditLine(mapCredits(props.choices, { pack: props.pack ?? null }))}
      </p>
      <Button
        variant="ghost"
        className="h-12 px-0"
        aria-expanded={full}
        aria-controls={id}
        onClick={() => setFull(!full)}
      >
        {full ? MAP_DATA_WORDS.hide : MAP_DATA_WORDS.show}
      </Button>
      <p id={id} hidden={!full} className="m-0 text-muted-foreground">
        {mapAttribution(props.choices, props.pack)}
      </p>
    </div>
  );
}

function MapEmptyPlate(props: MapEmpty) {
  const Icon = props.icon ?? MapPinOff;
  return (
    <Empty
      data-slot={MAP_SLOTS.empty}
      className="absolute top-1/2 left-1/2 w-[min(36ch,calc(100%-2rem))] flex-none -translate-1/2 bg-card p-4 shadow-lg"
    >
      <EmptyHeader>
        <EmptyMedia>
          <Icon aria-hidden />
        </EmptyMedia>
        <EmptyTitle role="heading" aria-level={3}>
          {props.title}
        </EmptyTitle>
        <EmptyDescription>{props.line}</EmptyDescription>
      </EmptyHeader>
      {props.action ? <EmptyContent>{props.action}</EmptyContent> : null}
    </Empty>
  );
}

/** What MapLibre draws, and what the chrome takes from it. */
interface GroundStyle {
  style: MapStyle;
  /** A light map: the club's lines take their stronger stroke. */
  light: boolean;
  /** The basemap of the club's pack where it is drawn: credited on the footer and in Map data. */
  packBasemap: Basemap | undefined;
}

/**
 * The ground for a map's layer choices (the catalog's style, with the club's pack right above its
 * base when the pack is of that base), else only the pack on its ground (`packStyle`: the sign-in
 * page's sample property, dimmed as a backdrop), in the page's theme; tilted, with the style's
 * terrain and sky. The club's zones and property line are drawn over it (withClubLayers).
 */
function groundOf(
  layers: LayerChoices | null,
  packs: readonly ReadyPack[],
  theme: ThemeName,
  backdrop: boolean,
  tilted: boolean,
  club: Omit<ClubDrawing, 'light' | 'picture'>,
): GroundStyle {
  const baseOfPack = (pack: ReadyPack) => {
    const basemap = basemapBySource(pack.source);
    return basemap && packBase(basemap.id);
  };
  const [first] = packs;
  const packOn = layers ? BASEMAP_LAYERS[layers.basemap].base : first && baseOfPack(first);
  const base = packOn ?? BASEMAP_LAYERS[CLUB_MAP_LAYER_CHOICES.basemap].base;
  // The packs of the base drawn (one per property), each its own source right above it.
  const drawn = packs.filter((pack) => baseOfPack(pack) === base);
  const clubPacks = drawn.map(packSource);
  const light = stylePalette(base, theme).light;
  const style = layers
    ? buildMapStyle(layers, { theme, clubPacks, ...(tilted ? { tilted } : {}) })
    : packStyle(base, { theme, clubPacks, ...(backdrop ? { opacity: opacity.backdrop } : {}) });
  return {
    style: withClubLayers(style, { ...club, light, picture: mapStylePicture(base, club.theme) }),
    light,
    packBasemap: drawn[0] ? basemapBySource(drawn[0].source) : undefined,
  };
}

/** MapLibre's zoom is a level under the plan's tile zoom (512 px tiles, not 256). */
const groundCamera = (view: View): GroundCamera => ({
  center: [view.lon, view.lat],
  zoom: view.zoom - TILE_ZOOM_OFFSET,
});

/** The plan's view of where MapLibre looks (a tilted map moved by its own gestures). */
const planView = (camera: GroundCamera): View => ({
  lon: camera.center[0],
  lat: camera.center[1],
  zoom: camera.zoom + TILE_ZOOM_OFFSET,
});

/** 3D: flat, tilted, or easing back to flat (MapLibre still drawing the club until it lands). */
type ThreeD = 'off' | 'on' | 'landing';

/**
 * MapLibre's picture of the ground (engine.ts, loaded on first use; at once once it has loaded).
 * Flat, it moves with the view and every gesture is the ground's around it (ClubMap). Tilted
 * (`threeD`), it tilts over `motionMs`, takes the gestures itself and tells the view where it
 * came to rest (`onMoved`), and eases to a view asked for; back flat, it says so once it has
 * landed (`onLanded`). Until MapLibre has loaded (and where it cannot), the map's plain ground
 * shows.
 */
function Ground(props: {
  /** The style, a new one only when it changed (ClubMap makes it with useMemo). */
  style: MapStyle;
  view: View;
  threeD: ThreeD;
  motionMs: number;
  onMoved: (view: View) => void;
  onLanded: () => void;
  /** The map once it is up (null once it is gone), for what rides on it (ClubMarkers). */
  onMap: (map: GroundMap | null) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<GroundMap | null>(null);
  // The style the map was last given.
  const drawn = useRef<MapStyle | null>(null);
  const latest = useLatest(props);
  useEffect(() => {
    let live = true;
    const up = (mount: MountGround) => {
      if (!live || !box.current) return;
      const { style, view } = latest.current;
      const ground = mount(box.current, style, groundCamera(view));
      drawn.current = style;
      ground.onMoveEnd((camera) => {
        if (latest.current.threeD === 'on') latest.current.onMoved(planView(camera));
      });
      map.current = ground;
      latest.current.onMap(ground);
    };
    const ready = loadedGround();
    if (ready) up(ready);
    else loadGround().then(up, () => undefined);
    return () => {
      live = false;
      map.current?.remove();
      map.current = null;
      drawn.current = null;
      // eslint-disable-next-line react-hooks/exhaustive-deps -- a useLatest ref: the cleanup tells the onMap of the latest render, on purpose
      latest.current.onMap(null);
    };
  }, [latest]);
  useEffect(() => {
    if (!map.current || drawn.current === props.style) return;
    drawn.current = props.style;
    map.current.setStyle(props.style);
  }, [props.style]);
  const { threeD } = props;
  useEffect(() => {
    const { motionMs, onLanded } = latest.current;
    if (threeD === 'on') void map.current?.tilt(TILT.pitch, motionMs);
    if (threeD !== 'landing') return;
    if (!map.current) return onLanded();
    let live = true;
    void map.current.tilt(0, motionMs).then(() => {
      if (live) latest.current.onLanded();
    });
    return () => {
      live = false;
    };
  }, [threeD, latest]);
  const { lon, lat, zoom } = props.view;
  useLayoutEffect(() => {
    const { view, threeD: now, motionMs } = latest.current;
    if (now === 'off') map.current?.jumpTo(groundCamera(view));
    else map.current?.easeTo(groundCamera(view), motionMs && TILT.moveMs);
  }, [lon, lat, zoom, latest]);
  return (
    <div
      ref={box}
      data-slot={MAP_SLOTS.basemap}
      data-tilted={threeD === 'off' ? undefined : threeD}
      className="absolute inset-0"
    />
  );
}

/**
 * The club's stands and zones' names, each a marker MapLibre pins to its place (engine.ts
 * `addMarker`; on the terrain when tilted), drawn from the shared tokens (Stand, ZoneLabel). The
 * names are those the shared label rule shows (`labels`, placed by `projection`): each zone's
 * moved off or hidden from the stands, each stand's on the side that fits. A stand that opens its
 * details (`onStandSelect`) is a 48 px button: a tap, Enter or Space opens it, and a tap on one
 * close to others (`standGroups`: their 48 px targets overlap) asks which one (`onPick`,
 * StandPicker), so none hides another (Enter, Space and a screen reader's click name the stand,
 * and open it at once; tilted, where no picker floats, a tap opens it too). With `hold` (club
 * admins, flat) a hold picks it up to move it (the shared standMove.ts). A zone that opens for
 * editing (`onZoneSelect`) has its name as a button over a 48 px tall target. The zones'
 * shapes and the property line are layers of the style (clubLayers.ts).
 */
function ClubMarkers(props: {
  map: GroundMap;
  projection: Projection;
  stands: readonly PlanStand[];
  zones: readonly PlanZone[];
  labels: PlacedMapLabels;
  tilted: boolean;
  onStandSelect?: ((stand: PlanStand) => void) | undefined;
  onStandHover?: ((stand: PlanStand | null) => void) | undefined;
  onPick: (id: string) => void;
  selectedId: string | null;
  hotId: string | null;
  hold?: StandHold | undefined;
  /** The map's box on the page, for a carried stand's place under the pointer. */
  box: () => DOMRect | undefined;
  /** Two fingers are pinching the map: nothing is picked up. */
  pinching: () => boolean;
  onZoneSelect?: ((zone: PlanZone) => void) | undefined;
  onZoneHover?: ((zone: PlanZone | null) => void) | undefined;
  /** The properties' names as placed with the zones' (`propertyNamePlaces`). */
  properties: readonly PlanZone[];
  selectedPropertyId: string | null;
  /** Makes each property's name a button that picks it (a tap on the picked one: none). */
  onPropertySelect?: ((propertyId: string | null) => void) | undefined;
}) {
  const { map, labels, projection, onStandSelect, onZoneSelect, onPropertySelect } = props;
  const holdHandlers = useStandHold(props);
  /** A place's name on the map: a picture, or with `select` a button over a 48 px tall target. */
  const nameMarker = (
    place: PlanZone,
    key: string,
    select?: { open: () => void; spoken: string; pressed?: boolean; hover?: HoverHandlers },
  ) => {
    const at = ringsLabelPoint(polygonRings(place.boundary));
    const label = labels.zones.get(place.id);
    if (!at || !label) return null;
    // The name's place (moved off a stand) from the place's own point, in px.
    const [x, y] = projection.project(...at);
    const [cx, cy] = middle(label.rect);
    const name = <ZoneLabel x={select ? 0 : cx - x} y={select ? 0 : cy - y} rows={label.rows} />;
    if (!select)
      return (
        <GroundMarker key={key} map={map} at={at} hidden>
          {name}
        </GroundMarker>
      );
    return (
      <GroundMarker key={key} map={map} at={at}>
        <g
          data-slot={MAP_SLOTS.zoneButton}
          transform={`translate(${(cx - x).toFixed(1)} ${(cy - y).toFixed(1)})`}
          className={mapTarget}
          role="button"
          // Out of the Tab order, as stands are (ClubMarkers): a name may sit far off the map;
          // the keyboard reaches each place through the Stands and zones list beside it.
          tabIndex={-1}
          aria-label={select.spoken}
          {...(select.pressed === undefined ? {} : { 'aria-pressed': select.pressed })}
          onClick={select.open}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            select.open();
          }}
          {...(select.hover ?? {})}
        >
          <TargetHit wide={Math.max(HIT, label.rect.width + 2 * PLATE_PAD)} />
          {name}
        </g>
      </GroundMarker>
    );
  };
  return (
    <>
      {props.zones.map((zone) =>
        nameMarker(
          zone,
          `zone-${zone.id}`,
          onZoneSelect && {
            open: () => onZoneSelect(zone),
            spoken: `${zone.name}, zone`,
            hover: hoverHandlers(props.onZoneHover, zone),
          },
        ),
      )}
      {props.properties.map((place) => {
        const id = propertyOfLabelId(place.id)!;
        const picked = id === props.selectedPropertyId;
        return nameMarker(
          place,
          place.id,
          onPropertySelect && {
            open: () => onPropertySelect(picked ? null : id),
            spoken: (picked ? PROPERTY_PICK.picked : PROPERTY_PICK.pick)(place.name),
            pressed: picked,
          },
        );
      })}
      {props.stands.map((stand) => {
        const at: [number, number] = [stand.lon, stand.lat];
        const label = labels.stands.get(stand.id);
        const hot = stand.id === props.hotId;
        if (!onStandSelect)
          return (
            <GroundMarker key={`stand-${stand.id}`} map={map} at={at} hidden>
              <Stand stand={stand} at={[0, 0]} label={label} hot={hot} />
            </GroundMarker>
          );
        const open = () => onStandSelect(stand);
        return (
          <GroundMarker key={`stand-${stand.id}`} map={map} at={at}>
            <Stand
              stand={stand}
              at={[0, 0]}
              label={label}
              hot={hot}
              lifted={props.hold?.liftedId === stand.id}
              button={{
                // A pointer's click has a count (`detail`); a key's or a screen reader's has none.
                onClick: (e: MouseEvent) => {
                  if (holdHandlers.tookClick()) return;
                  if (!props.tilted && labels.groups.has(stand.id) && e.detail > 0)
                    props.onPick(stand.id);
                  else open();
                },
                onKeyDown: (e: KeyboardEvent) => {
                  if (e.key !== 'Enter' && e.key !== ' ') return;
                  e.preventDefault(); // Space would scroll the page
                  open();
                },
                selected: stand.id === props.selectedId,
                ...hoverHandlers(props.onStandHover, stand),
                ...(props.hold ? holdHandlers.on(stand, props.hold) : {}),
              }}
            />
          </GroundMarker>
        );
      })}
    </>
  );
}

/**
 * A press on a stand (the shared standMove.ts steps) for `hold`: its hold timer picks the stand
 * up, a drag carries it, letting go puts it down or opens its menu, and a right-click opens the
 * menu. `tookClick` says whether the click that follows was the hold's (a pick-up or the menu),
 * not a tap.
 */
function useStandHold(props: {
  projection: Projection;
  box: () => DOMRect | undefined;
  pinching: () => boolean;
}) {
  const press = useRef<{ press: StandPress; timer: ReturnType<typeof setTimeout> } | null>(null);
  const heldClick = useRef(false);
  useEffect(() => () => clearTimeout(press.current?.timer), []);
  const ground = (e: PointerEvent) => props.projection.unproject(...mapPoint(props.box(), e));
  const stop = () => {
    clearTimeout(press.current?.timer);
    press.current = null;
  };
  const on = (stand: PlanStand, h: StandHold) => ({
    onPointerDown: (e: PointerEvent<SVGGElement>) => {
      if (e.button !== 0 || props.pinching()) return;
      stop();
      heldClick.current = false;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      const timer = setTimeout(() => {
        const p = press.current;
        if (!p || props.pinching()) return stop();
        p.press = pressHeld(p.press);
        if (pressLifted(p.press)) h.onLift(stand);
      }, STAND_HOLD_MS);
      press.current = { press: pressStart([e.clientX, e.clientY]), timer };
    },
    onPointerMove: (e: PointerEvent<SVGGElement>) => {
      const p = press.current;
      if (!p) return;
      p.press = pressMoved(p.press, [e.clientX, e.clientY]);
      if (p.press.phase === 'panning') clearTimeout(p.timer);
      if (p.press.phase === 'dragging') h.onCarry(ground(e));
    },
    onPointerUp: (e: PointerEvent<SVGGElement>) => {
      const p = press.current;
      stop();
      if (!p || props.pinching()) return;
      const end = pressEnd(p.press);
      if (end !== 'drop' && end !== 'menu') return;
      heldClick.current = true;
      h.onLetGo(end === 'drop' ? ground(e) : null);
    },
    onPointerCancel: () => {
      const p = press.current;
      stop();
      if (pressLifted(p?.press ?? null)) h.onCancel();
    },
    onContextMenu: (e: MouseEvent) => {
      e.preventDefault(); // the browser's own menu
      // A phone's browser calls a long touch a context menu too: the hold has it already.
      if (press.current) return;
      h.onMenu(stand);
    },
  });
  const tookClick = () => {
    if (!heldClick.current) return false;
    heldClick.current = false;
    return true;
  };
  return { on, tookClick };
}

/**
 * Something drawn at a place on the map: an SVG whose (0, 0) MapLibre keeps at `at` ([lon, lat])
 * as the map moves (on the terrain when tilted). It lets every tap through but on its targets;
 * `hidden` (no targets in it): a part of the picture, out of the screen reader's way.
 */
function GroundMarker(props: {
  map: GroundMap;
  at: [number, number];
  hidden?: boolean;
  children: ReactNode;
}) {
  const [element] = useState(() => {
    const div = document.createElement('div');
    div.dataset.slot = MAP_SLOTS.groundMarker;
    div.className = 'size-0';
    return div;
  });
  const [lon, lat] = props.at;
  const marker = useRef<GroundMarkerHandle | null>(null);
  useEffect(() => {
    const pinned = props.map.addMarker(element, [lon, lat]);
    marker.current = pinned;
    return () => {
      pinned.remove();
      marker.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- adds the marker once per map; the next effect moves it, so a move never re-adds it
  }, [props.map, element]);
  useEffect(() => marker.current?.moveTo([lon, lat]), [lon, lat]);
  return createPortal(
    <svg
      className="pointer-events-none absolute top-0 left-0 block overflow-visible"
      width={1}
      height={1}
      aria-hidden={props.hidden || undefined}
    >
      {props.children}
    </svg>,
    element,
  );
}

/** A credit line's height, px: the 13 px text and its halo. */
const CREDIT_LINE_HEIGHT = Math.round(CREDIT_FIT.px * 1.25);

/**
 * The footer's credit fitted to the room right of the scale on the footer line (`footerLineWidth`:
 * the map's width, less a side sheet it sits beside, `shift`) (mapCredit.ts `fitCredit`: whole,
 * short, else "©" and the info button, always one line), measured with the footer's own text
 * before paint each time the credit, the scale's length, the map's width or the shift changes; where nothing
 * can be measured (no layout) by the shared estimate, which errs wide.
 */
function useCreditFit(
  credits: readonly CreditId[],
  scaleLabel: string | null,
  x: number,
  width: number,
  shift: number,
) {
  const measureRef = useRef<SVGTextElement>(null);
  /** Where nothing can be measured: the shared estimate, which errs wide. */
  const estimate = estimateCreditWidth;
  const fitFor = (measure: (text: string) => number) => {
    const labelWidth = scaleLabel === null ? 0 : measure(scaleLabel);
    const left = x + (scaleLabel === null ? 0 : labelWidth + FOOTER_GAP.credit);
    const fit = fitCredit(credits, footerLineWidth(width, shift) - left, measure);
    // The info button after a short credit's last line, or in place of a collapsed one.
    const last = fit.lines[fit.lines.length - 1];
    return { left, labelWidth, fit, infoLeft: last === undefined ? left : left + measure(last) };
  };
  const key = `${width} ${shift} ${x} ${scaleLabel} ${credits.join()}`;
  const [measured, setMeasured] = useState<({ key: string } & ReturnType<typeof fitFor>) | null>(
    null,
  );
  // eslint-disable-next-line react-hooks/exhaustive-deps -- runs after every render on purpose (the probe can mount late); the key check ends the loop
  useLayoutEffect(() => {
    const probe = measureRef.current;
    if (measured?.key === key || !probe || typeof probe.getComputedTextLength !== 'function')
      return;
    const measure = (text: string) => {
      probe.textContent = text;
      return probe.getComputedTextLength();
    };
    setMeasured({ key, ...fitFor(measure) });
  });
  return { measureRef, ...(measured?.key === key ? measured : fitFor(estimate)) };
}

/**
 * The footer line (redesign spec 6.4): the scale bar and its length on a translucent backing
 * (mapChrome.scale.backing, so they read where place labels run under them), then the credit on
 * the map's halo, all in the map style's picture (`--map-style-*`, never the page's theme), bottom left (no scale holds across a tilted map: only
 * the credit then). The credit takes one line, never under 13 px; where even the short credit
 * does not fit it collapses to "©" and an info button listing every credit. A sheet over the map lifts it by --map-footer-lift (MapSheet sets it, live while
 * dragging), so it rides the sheet's top with the clearance under it; beside a side sheet it
 * moves right (--map-footer-shift).
 */
function MapFooter(props: {
  credits: readonly CreditId[];
  tilted: boolean;
  projection: Projection;
  width: number;
  /** Beside a side sheet, how far right it sits (--map-footer-shift), px. */
  shift: number;
  height: number;
}) {
  const { projection, width, height, tilted } = props;
  const scale = scaleBar(projection.metresPerPx, SCALE.maxWidth);
  const labelX = scale.length + FOOTER_GAP.label;
  const credit = useCreditFit(
    props.credits,
    tilted ? null : scale.label,
    tilted ? 0 : labelX,
    width,
    props.shift,
  );
  const bar = `M0 ${-SCALE.tick} V0 H${scale.length.toFixed(1)} V${-SCALE.tick}`;
  const ride =
    'transition-[opacity,visibility,translate] [translate:var(--map-footer-shift,0px)_calc(-1*var(--map-footer-lift,0px))] in-data-sheet-dragging:transition-none';
  const { lines } = credit.fit;
  const svg = useRef<SVGSVGElement>(null);
  const rise = creditRise(lines.length, creditHasInfo(credit.fit));
  useLayoutEffect(() => {
    // The legend chips stack above the credit (MapLegend): set on the map's box they share.
    svg.current?.parentElement?.style.setProperty('--map-credit-rise', `${rise}px`);
  }, [rise]);
  return (
    <>
      <svg
        ref={svg}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 block"
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
      >
        <g
          data-slot={MAP_SLOTS.footer}
          transform={`translate(${mapChrome.inset} ${height - FOOTER_BASELINE})`}
          className={cn(mapFade, 'pointer-events-none', ride)}
        >
          {tilted ? null : (
            <>
              <rect
                data-slot={MAP_SLOTS.scaleBacking}
                x={-SCALE.backing.pad}
                y={-SCALE_BACKING.top}
                width={labelX + credit.labelWidth + 2 * SCALE.backing.pad}
                height={SCALE_BACKING.top + SCALE_BACKING.bottom}
                rx={SCALE.backing.radius}
                className="fill-(--map-style-backing)"
              />
              <path
                d={bar}
                className="fill-none stroke-(--map-style-halo) [stroke-linejoin:round]"
                strokeWidth={SCALE.stroke + 2 * LABEL.text.halo}
              />
              <path
                d={bar}
                className="fill-none stroke-(--map-style-text)"
                strokeWidth={SCALE.stroke}
              />
              <text
                x={labelX}
                y={0}
                className={cn(haloText, 'text-small font-medium tabular-nums')}
              >
                {scale.label}
              </text>
            </>
          )}
          {lines.length ? (
            <text
              data-slot={MAP_SLOTS.credit}
              data-credit={credit.fit.form}
              x={credit.left}
              y={0}
              className={cn(haloText, 'text-small font-medium')}
            >
              {lines.map((line, i) => (
                <tspan key={i} x={credit.left} y={-(lines.length - 1 - i) * CREDIT_LINE_HEIGHT}>
                  {line}
                </tspan>
              ))}
            </text>
          ) : null}
          {/* Measures the footer's words in its own font (useCreditFit); never seen. */}
          <text
            ref={credit.measureRef}
            visibility="hidden"
            className="text-small font-medium tabular-nums"
          />
        </g>
      </svg>
      {creditHasInfo(credit.fit) ? (
        <CreditInfo
          credits={props.credits}
          collapsed={credit.fit.form === 'collapsed'}
          left={mapChrome.inset + credit.infoLeft}
        />
      ) : null}
    </>
  );
}

/** The credit's info button's 48 px target, centred on the footer line (never below the map). */
const CREDIT_INFO_BOTTOM = Math.max(
  0,
  FOOTER_BASELINE - sizes.minTapTarget / 2 - CREDIT_FIT.px / 3,
);

/**
 * How far the legend chips rise over their place above the footer line (`--map-credit-rise`),
 * px: past a credit's second line, and with an info button, until the chip's own 48 px target
 * clears the button's (UI Director's re-review, 2026-12-06: the chip covered the credit at 390).
 */
export function creditRise(lines: number, info: boolean): number {
  const { footer, legend } = mapChrome;
  const chipBottom = footer.clearance + footer.height + legend.gap;
  const chipHitBelow = (sizes.minTapTarget - legend.line) / 2;
  return Math.max(
    0,
    (lines - 1) * CREDIT_LINE_HEIGHT,
    info ? CREDIT_INFO_BOTTOM + sizes.minTapTarget - chipBottom + chipHitBelow : 0,
  );
}

/**
 * The credit's info button (a 48 px target) on the footer line, after a short credit's last line
 * or, collapsed, as "©" in its place: it opens the list of every credit in full (`creditWords`);
 * their whole words are under Layers' Map data too. It rides the footer with a sheet
 * (--map-footer-lift, --map-footer-shift) as the legend does; its place is a CSS variable set on
 * the element (CSSOM, so the CSP's style-src 'self' holds). Its icon starts at `left`, the target
 * centred on it.
 */
function CreditInfo(props: { credits: readonly CreditId[]; collapsed: boolean; left: number }) {
  const ref = useRef<HTMLDivElement>(null);
  // A short credit's icon sits a gap after its words; the target is centred on the icon.
  const iconLeft = props.collapsed
    ? props.left
    : props.left + (CREDIT_FIT.info - CREDIT_FIT.icon) / 2;
  const left = props.collapsed ? props.left : iconLeft - (sizes.minTapTarget - CREDIT_FIT.icon) / 2;
  useLayoutEffect(() => {
    ref.current?.style.setProperty('--credit-left', `${left}px`);
    ref.current?.style.setProperty('--credit-bottom', `${CREDIT_INFO_BOTTOM}px`);
  }, [left]);
  return (
    <div
      ref={ref}
      data-slot={MAP_SLOTS.credit}
      data-credit="collapsed"
      className={cn(
        'absolute bottom-[calc(var(--credit-bottom)+var(--map-footer-lift,0px))] left-[calc(var(--credit-left)+var(--map-footer-shift,0px))] z-2 transition-[opacity,visibility,bottom,left] in-data-sheet-dragging:transition-none',
        mapFade,
      )}
    >
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={CREDIT_WORDS.button}
            className={cn(
              'flex size-12 items-center justify-center gap-0.5 text-small font-medium',
              haloHtmlText,
              focusRing,
            )}
          >
            {props.collapsed ? <span aria-hidden>{CREDIT_WORDS.mark}</span> : null}
            <Info aria-hidden className="size-4" />
          </button>
        </PopoverTrigger>
        <PopoverContent side="top" align="start" className="grid gap-1 text-small">
          <p className="m-0 font-semibold">{CREDIT_WORDS.title}</p>
          <ul className="m-0 grid list-none gap-1 p-0 text-muted-foreground">
            {creditWords(props.credits, 'full').map((words) => (
              <li key={words}>{words}</li>
            ))}
          </ul>
        </PopoverContent>
      </Popover>
    </div>
  );
}

/**
 * The property line's mark in SVG, from the tokens MapLibre draws the line with (the shared
 * `propertyLineLayers`): `map-line` solid over its whole dark `map-casing` (mapChrome.lines.property). The
 * map key's swatch, and the closed shape an editor is drawing over the map (DrawLayer), which
 * follows its corners as they are dragged.
 */
export function PropertyLine(props: { d: string }) {
  const line = mapChrome.lines.property;
  return (
    <g
      data-slot={MAP_SLOTS.propertyLine}
      className="[stroke-linecap:round] [stroke-linejoin:round]"
    >
      <path
        data-slot={MAP_SLOTS.propertyCasing}
        d={props.d}
        className="fill-none stroke-map-casing"
        strokeWidth={line.casing}
      />
      <path d={props.d} className="fill-none stroke-map-line" strokeWidth={line.width} />
    </g>
  );
}

/**
 * A club zone's mark in SVG (`zoneOutline`, the tokens MapLibre draws zones with, as the app
 * does): its edge one 2 px dashed line in the zone colour (`dash` on, `gap` off) over a wider
 * light halo (drawn whole on Topo's light paper) and a light wash of the colour. The map key's
 * swatch and a zone's row in Stands and zones.
 */
export function ZoneShape(props: { d: string; zone?: MapPicture['zone'] }) {
  const { halo } = zoneOutline;
  // Its colour and its band's: the map style's picture's (a key over Red light: its reds).
  const zone = props.zone ?? mapPictures.dark.zone;
  return (
    <g data-slot={MAP_SLOTS.zone} className="[stroke-linejoin:round]">
      <path
        data-slot={MAP_SLOTS.zoneHalo}
        d={props.d}
        className="fill-none group-data-light/map:[stroke-opacity:1]"
        stroke={zone.halo}
        strokeWidth={halo.width}
        strokeOpacity={halo.opacity}
      />
      <path
        data-slot={MAP_SLOTS.zoneEdge}
        d={props.d}
        fill={zone.color}
        fillOpacity={zoneOutline.fillOpacity}
        stroke={zone.color}
        strokeWidth={zoneOutline.width}
        strokeDasharray={`${zoneOutline.dash} ${zoneOutline.gap}`}
      />
    </g>
  );
}

/** A zone's name over the ground: 13/500, letter-spaced, on the map's halo, centred on (x, y). */
function ZoneLabel(props: { x: number; y: number; rows: readonly string[] }) {
  // Its rows centred on (x, y), a line apart (a long property name takes two, never cut short).
  const top = props.y + LABEL_BASELINE - ((props.rows.length - 1) * LABEL_LINE) / 2;
  return (
    <text
      data-slot={MAP_SLOTS.zoneLabel}
      className={cn(haloText, 'pointer-events-none text-zone-label')}
      x={props.x.toFixed(1)}
      y={top.toFixed(1)}
      textAnchor="middle"
    >
      {props.rows.map((row, i) => (
        <tspan key={i} x={props.x.toFixed(1)} dy={i ? LABEL_LINE : 0}>
          {/* The space between rows keeps the words apart in its text, which must read as its
              button's name (a missing one fails axe's label-content-name-mismatch). */}
          {i < props.rows.length - 1 ? `${row} ` : row}
        </tspan>
      ))}
    </text>
  );
}

/** A layer over the picture: it lets every tap through except on what it marks as a target. */
export function MapLayer(props: {
  width: number;
  height: number;
  label: string;
  children: ReactNode;
}) {
  const { width, height } = props;
  const theme = useContext(GroundTheme);
  return (
    <svg
      data-slot={MAP_SLOTS.layer}
      // Drawn on the ground, so in the map style's theme, as the ground's marks are.
      {...(theme ? { [THEME_ATTRIBUTE]: theme } : {})}
      className="pointer-events-none absolute inset-0 block"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="group"
      aria-label={props.label}
    >
      {props.children}
    </svg>
  );
}

/**
 * The map style's theme (shared `mapTheme`) for what an editor draws on the ground (MapLayer: its
 * corners, handles and cross), as the ground's own marks take it (`THEME_ATTRIBUTE`).
 */
const GroundTheme = createContext<ThemeName | null>(null);

/** A map target (a stand, a zone's name, a corner): it takes taps, and focus rings its 48 px square. */
export const mapTarget = 'group/target pointer-events-auto cursor-pointer outline-none';
/** The 48 px square that takes a target's taps; focus draws the ring around it. */
export const targetHit =
  'fill-transparent stroke-none group-focus-visible/target:stroke-ring group-focus-visible/target:[stroke-width:2]';

/** A 48 px square around (0, 0) (or `wide` across) that takes a map target's taps. */
export function TargetHit(props: { wide?: number; slot?: string }) {
  const wide = props.wide ?? HIT;
  return (
    <rect
      data-slot={props.slot ?? MAP_SLOTS.standHit}
      className={targetHit}
      x={-wide / 2}
      y={-HIT / 2}
      width={wide}
      height={HIT}
      rx={uiRadius.md}
    />
  );
}

/**
 * A plate (a dialog) floating beside a stand (StandPicker, StandMenu): beside it where there is room (the
 * right first), else over it, and centred on it up and down, within the map's inset and above
 * the bar along its bottom (`bottom`, the sheet's peek); with more than fits, it scrolls. Placed
 * by custom properties set from script (CSSOM), so the CSP needs no inline styles. Focus moves
 * into it, so Tab, Enter and a screen reader start at its first button.
 */
function FloatBeside(props: {
  at: [number, number];
  width: number;
  height: number;
  /** Room taken along the map's bottom edge by a bar over it, px. */
  bottom: number;
  slot: string;
  /** Its name: the id of its title, or the words. */
  labelledBy?: string;
  label?: string;
  children: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const [x, y] = props.at;
  const inset = mapChrome.inset;
  const wide = Math.min(STAND_PICKER.width, props.width - 2 * inset);
  const off = HIT / 2 + PICKER_GAP;
  const left =
    x + off + wide <= props.width - inset
      ? x + off
      : x - off - wide >= inset
        ? x - off - wide
        : Math.max(inset, Math.min(x - wide / 2, props.width - inset - wide));
  const room = props.height - props.bottom - 2 * inset;
  const count = Children.count(props.children);
  useLayoutEffect(() => {
    const element = panel.current;
    if (!element) return;
    const tall = Math.min(element.offsetHeight, room);
    const top = Math.max(inset, Math.min(y - tall / 2, inset + room - tall));
    element.style.setProperty('--picker-left', `${left}px`);
    element.style.setProperty('--picker-top', `${top}px`);
    element.style.setProperty('--picker-width', `${wide}px`);
    element.style.setProperty('--picker-room', `${Math.max(HIT, room)}px`);
  }, [left, y, room, wide, count, inset]);
  useEffect(() => panel.current?.querySelector('button')?.focus(), []);
  return (
    <div
      ref={panel}
      data-slot={props.slot}
      role="dialog"
      aria-labelledby={props.labelledBy}
      aria-label={props.label}
      className={cn(
        'absolute top-(--picker-top) left-(--picker-left) z-3 grid max-h-(--picker-room) w-(--picker-width) content-start overflow-y-auto rounded-lg p-1 text-foreground',
        hudSurface,
      )}
    >
      {props.children}
    </div>
  );
}

/**
 * Which stand? The stands close together that a tap landed on (`standGroups`), one 48 px row
 * each with its icon, name and status, floating beside the tapped stand (FloatBeside); a row
 * opens that stand. A tap on the map, a move or Esc closes it.
 */
function StandPicker(props: {
  stands: readonly PlanStand[];
  at: [number, number];
  width: number;
  height: number;
  /** Room taken along the map's bottom edge by a bar over it, px. */
  bottom: number;
  onSelect: (stand: PlanStand) => void;
}) {
  const titleId = useId();
  return (
    <FloatBeside
      slot={MAP_SLOTS.standPicker}
      labelledBy={titleId}
      at={props.at}
      width={props.width}
      height={props.height}
      bottom={props.bottom}
    >
      <p id={titleId} className="m-0 px-2 py-1.5 text-section-head text-muted-foreground">
        {STAND_PICKER.title}
      </p>
      {props.stands.map((stand) => {
        const Icon = standIcon(stand.type);
        return (
          <Button
            key={stand.id}
            variant="ghost"
            data-closed={!stand.active || undefined}
            className={floatRow}
            aria-label={standSpoken(stand)}
            onClick={() => props.onSelect(stand)}
          >
            <Icon aria-hidden className="text-muted-foreground" />
            <span className="truncate">{stand.name}</span>
          </Button>
        );
      })}
    </FloatBeside>
  );
}

/** One 48 px row of a plate floating beside a stand (a picker's stand, a menu's item). */
export const floatRow =
  'h-hit w-full justify-start px-2 text-body font-normal data-closed:text-muted-foreground';

/**
 * Picking a stand up (club admins at rest; the shared standMove.ts). A hold of STAND_HOLD_MS
 * on a stand picks it up (`onLift`), a drag carries it (`onCarry`, where it is on the ground) and
 * letting go puts it down (`onLetGo`, with where, or null where it was: its menu). A right-click,
 * or the keyboard's menu key, opens the menu at once (`onMenu`).
 */
export interface StandHold {
  /** The stand in hand: drawn lifted. */
  liftedId: string | null;
  onLift: (stand: PlanStand) => void;
  onCarry: (to: [number, number]) => void;
  onLetGo: (to: [number, number] | null) => void;
  /** The press was taken away (the browser cancelled it): put it back. */
  onCancel: () => void;
  onMenu: (stand: PlanStand) => void;
}

/** A stand's menu, floating beside it (a dialog): its name and its items (a role="menu"). */
export interface StandMenu {
  id: string;
  label: string;
  children: ReactNode;
  onClose: () => void;
}

/** The pointer or focus reaching a stand or a zone's name on the map, and leaving it. */
type HoverHandlers = Partial<
  Record<'onPointerEnter' | 'onPointerLeave' | 'onFocus' | 'onBlur', () => void>
>;
function hoverHandlers<T>(onHover: ((item: T | null) => void) | undefined, item: T): HoverHandlers {
  if (!onHover) return {};
  const on = () => onHover(item);
  const off = () => onHover(null);
  return { onPointerEnter: on, onPointerLeave: off, onFocus: on, onBlur: off };
}

/** A stand as read out: its name first (what a voice-control user says), its status and type. */
const standSpoken = (stand: PlanStand) =>
  `${stand.name}, ${STAND_STATUS_LABELS[stand.active ? 'open' : 'closed']}, ${STAND_TYPE_LABELS[stand.type]}`;

/**
 * A stand's marker (redesign spec 3): a 28 px rounded square in `card` with a 1 px edge and its
 * type's 16 px icon; the stand that is open (`selected`) or lit up from its row (`hot`) gets a
 * 2 px `primary` ring. A closed stand's icon and name are drawn quieter.
 */
export function StandMarker(props: {
  type: StandType;
  closed?: boolean;
  ring?: boolean;
  /** The marker's box size, px (the map key draws it smaller). */
  size?: number;
}) {
  const size = props.size ?? STAND;
  const Icon = standIcon(props.type);
  const ring = size + 2 * (RING_GAP + RING_WIDTH / 2);
  return (
    <>
      {props.ring ? (
        <rect
          className="fill-none stroke-primary"
          x={-ring / 2}
          y={-ring / 2}
          width={ring}
          height={ring}
          rx={uiRadius.md + RING_GAP}
          strokeWidth={RING_WIDTH}
        />
      ) : null}
      <rect
        data-slot={MAP_SLOTS.standBox}
        className="fill-card stroke-hud-border [filter:drop-shadow(var(--ui-shadow-xs))] group-hover/target:fill-accent"
        x={-size / 2}
        y={-size / 2}
        width={size}
        height={size}
        rx={uiRadius.md}
        strokeWidth={1}
      />
      <Icon
        x={-ICON / 2}
        y={-ICON / 2}
        size={ICON}
        aria-hidden
        className={props.closed ? 'text-muted-foreground' : 'text-foreground'}
      />
    </>
  );
}

/**
 * A stand: its marker (a 48 px target when it is a button) and, where there is room (`label`),
 * its name beside it: no box, 13 px semibold text on the map's halo (mapChrome.labels), capped
 * at 140 px. Open or Closed is read out with the name and shown in the stand's details.
 */
function Stand(props: {
  stand: PlanStand;
  at: [number, number];
  /** Its name, where it shows (`placeMapLabels`); else an icon only. */
  label?: StandLabelLayout | undefined;
  /** A stand that opens its details (ClubMarkers). */
  button?: {
    onClick: (e: MouseEvent) => void;
    onKeyDown: (e: KeyboardEvent) => void;
    selected: boolean;
  } & HoverHandlers;
  /** Lit up from its row beside the map. */
  hot?: boolean;
  /** Picked up to move (StandHold): ringed, and a little larger. */
  lifted?: boolean;
}) {
  const { stand, button } = props;
  const { selected, ...handlers } = button ?? {};
  const [x, y] = props.at;
  const label = props.label;
  return (
    <g
      data-slot={MAP_SLOTS.stand}
      data-selected={selected || undefined}
      data-hot={props.hot || undefined}
      data-closed={!stand.active || undefined}
      data-lifted={props.lifted || undefined}
      transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}
      className={cn(button && mapTarget, props.lifted && 'cursor-grabbing')}
      {...(button
        ? {
            role: 'button',
            // Out of the Tab order (UI Director, 2026-12-11: stops far off the map lost the
            // cursor); the Stands and zones list reaches each stand by keyboard.
            tabIndex: -1,
            'aria-label': standSpoken(stand),
            'aria-haspopup': 'dialog' as const,
            ...handlers,
          }
        : {})}
    >
      {button ? <TargetHit /> : null}
      <g transform={props.lifted ? LIFTED : undefined}>
        <StandMarker
          type={stand.type}
          closed={!stand.active}
          ring={Boolean(selected) || Boolean(props.hot) || Boolean(props.lifted)}
        />
      </g>
      {label ? (
        <text
          data-slot={MAP_SLOTS.standLabel}
          data-side={label.side}
          className={cn(
            haloText,
            'pointer-events-none text-map-label',
            !stand.active && 'fill-(--map-style-quiet)',
          )}
          x={(label.offset + LABEL.text.halo).toFixed(1)}
          y={(label.dy + LABEL_BASELINE).toFixed(1)}
          data-width={label.width.toFixed(1)}
        >
          {label.text}
        </text>
      ) : null}
    </g>
  );
}
