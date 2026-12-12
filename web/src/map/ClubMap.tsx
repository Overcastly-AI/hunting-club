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
  mapChrome,
  MAP_STYLE_ATTRIBUTE,
  mapPictures,
  REDUCED_MOTION_MEDIA,
  THEME_ATTRIBUTE,
  type Rect,
  FOOTER_ROW,
} from '@huntclub/design';
import {
  asksToFindLand,
  canTilt,
  CLUB_MAP_LAYER_CHOICES,
  FIND_YOUR_LAND,
  placeSearchNear,
  hideLegend,
  keepHiddenLegends,
  mapCredits,
  mapPackPath,
  mapLegends,
  mapOpening,
  openLegend,
  overlayOpacity,
  placeView,
  polygonRings,
  showLegend,
  TILT,
  toggleLegend,
  TAP_SLOP,
  type BasemapId,
  type Bounds,
  type LayerChoices,
  type OverlayId,
  type PlaceResult,
  polygonBounds,
  propertyNamePlaces,
} from '@huntclub/shared';
import { TooltipProvider } from '@huntclub/ui/components/tooltip';
import { PortalTheme } from '@huntclub/ui/lib/portalTheme';
import { cn } from '@huntclub/ui/lib/utils';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import type { ClubApi } from '../api/types';
import { useElementSize, type Size } from '../components/useElementSize';
import { useMediaQuery } from '@huntclub/ui/hooks/use-media-query';
import { useColorTheme } from '../theme/useColorTheme';
import { useMapDrawing, useSurfaceTheme } from './basemap';
import { type GroundMap } from './engine';
import { onPackUnreadable, type ReadyPack } from './packProtocol';
import { mapBox } from './classes';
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
  type View,
} from './plan';
import { MAP_SLOTS, slot } from './slots';
import {
  type MapEmpty,
  type MapFrame,
  type PlanProperty,
  type PlanStand,
  type PlanZone,
  type StandHold,
  type StandMenu,
} from './mapTypes';
import {
  EDGE,
  FALLBACK_SIZE,
  GESTURES,
  KEY_PAN_PX,
  NO_PACKS,
  NO_PROPERTIES,
  WHEEL_ZOOM_PER_PX,
  fitOnce,
  mapPoint,
  type OwnFit,
} from './clubMapLayout';
import { NO_LABELS, mapLabels } from './mapLabels';
import { MapFooter } from './MapFooter';
import { canLocate, type LocationFix, useLocate } from './useLocate';
import { YouDot } from './YouDot';
import { MapControls } from './MapControls';
import { MapEmptyPlate } from './MapEmptyPlate';
import { groundOf } from './groundStyle';
import { Ground, type ThreeD } from './Ground';
import { ClubMarkers } from './ClubMarkers';
import { GroundTheme } from './MapLayer';
import { FloatBeside, StandPicker } from './FloatBeside';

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
  const closeMenu = useRef(props.standMenu?.onClose);
  closeMenu.current = props.standMenu?.onClose;
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') closeMenu.current?.();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menuOpen]);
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
  const latest = useRef({ projection, width, height });
  latest.current = { projection, width, height };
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
  }, [interactive, tilted]);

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
