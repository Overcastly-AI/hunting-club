// The club plan: the club's own property line, areas and stands, for the admin pages where the
// map is the page (docs/DESIGN.md "The map is the page"). Under it, live USGS tiles of the chosen
// basemap (basemap.ts: plain images from the one USGS host the CSP allows), over the club's own
// map pack when one is ready, which still shows offline; with neither, a plain ground. An
// `interactive` map pans and zooms (drag, wheel, arrow keys, its own buttons on a desktop, and
// on touch a two-finger pinch anywhere on the map or a double tap on its ground) and goes
// anywhere, so an admin with nothing drawn yet can find the property. It draws only real
// geometry: nothing here is decoration or a sample unless the caller says so. Everything is
// SVG with classes, so the CSP needs no inline styles.
import {
  EDIT_PADDING,
  fontSize,
  fontWidth,
  ICON_SIZE,
  mapChrome,
  placeMapLabels,
  radii,
  sizes,
  space,
  STAND_PICKER,
  textWidth,
  type PlacedMapLabels,
  type Rect,
  type StandLabelLayout,
} from '@huntclub/design';
import {
  BASEMAP_IDS,
  BASEMAPS,
  polygonRings,
  ringsLabelPoint,
  STAND_STATUS_LABELS,
  STAND_TYPE_LABELS,
  TAP_SLOP,
  type BasemapId,
  type Bounds,
  type StandType,
} from '@huntclub/shared';
import {
  Layers,
  LocateFixed,
  MapPinOff,
  Maximize,
  Minus,
  Plus,
  type LucideIcon,
} from 'lucide-react';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { Button, EmptyState, Popover, Segmented, Switch } from '../components/ui';
import { standIcon } from '../components/standIcons';
import { useElementSize, type Size } from '../components/useElementSize';
import { cx } from '../components/ui/cx';
import { liveBasemap, type BasemapPicture } from './basemap';
import {
  DEFAULT_VIEW,
  fitView,
  LOCATION_ZOOM,
  panView,
  pinchView,
  planBounds,
  ringsPath,
  scaleBar,
  viewProjection,
  zoomView,
  type Insets,
  type Pinch,
  type PlanGeometry,
  type Projection,
  type View,
} from './plan';

export interface PlanStand {
  id: string;
  name: string;
  type: StandType;
  lat: number;
  lon: number;
  active: boolean;
}

export interface PlanArea {
  id: string;
  name: string;
  boundary: { coordinates: unknown };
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
/** The scale bar's longest length, in px: it shares the footer line with the credit. */
const SCALE_MAX_PX = 96;
/** Gaps on the footer line: bar to its length, length to the credit, in px. */
const FOOTER_GAP = { label: 6, credit: 12 };
/**
 * Where the footer line's baseline sits above the map's bottom (or the sheet's top), in px: the
 * clearance, then room for the text's descenders and its halo.
 */
const FOOTER_BASELINE =
  mapChrome.footer.clearance + Math.ceil(fontSize.mapLabelMin * 0.25 + sizes.mapHaloWidth / 2);
/** Stand marker and label geometry (mapChrome.labels). */
const LABEL = mapChrome.labels;
const STAND = LABEL.marker;
/** A stand that opens its details is tapped over a 48 px square around the marker. */
const HIT = sizes.minTapTarget;
const ICON = ICON_SIZE.md;
/** Padding around an area name's tap target. */
const PLATE_PAD = 8;
/** Arrow keys move the map this many px (ten times that with Shift). */
export const KEY_PAN_PX = 64;
/** One wheel notch (100 px of scroll) zooms this many levels. */
const WHEEL_ZOOM_PER_PX = 1 / 200;
const GESTURES = mapChrome.gestures;

/** From a label's middle to its text's baseline, px (13 px text, centred on its halo). */
const LABEL_BASELINE = LABEL.text.size * 0.35;
/** No names (a compact map, or nothing drawn yet). */
const NO_LABELS: PlacedMapLabels = { stands: new Map(), areas: new Map(), groups: new Map() };
/** The gap between a tapped stand's 48 px target and the picker of the stands close to it. */
const PICKER_GAP = space[1];

/**
 * Which names show and where (docs/DESIGN.md "Map chrome" 8, the app's own rule): stands'
 * names from zoom 15 where they fit, and each area's name inside its north edge, moved off or
 * hidden from any stand or stand name it would cover, and none on the sheet (`covered`,
 * `sheetCovers`; `placeMapLabels`).
 */
function mapLabels(
  stands: readonly PlanStand[],
  areas: readonly PlanArea[],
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
    areas.flatMap((area) => {
      const point = ringsLabelPoint(polygonRings(area.boundary));
      return point ? [{ id: area.id, name: area.name, ...at(...point) }] : [];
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

/** What the Layers popover shows or hides on the map. */
export interface ShownLayers {
  stands: boolean;
  areas: boolean;
}

/** A pointer's position in the map's own px. */
export const mapPoint = (box: DOMRect | undefined, e: { clientX: number; clientY: number }) =>
  [e.clientX - (box?.left ?? 0), e.clientY - (box?.top ?? 0)] as [number, number];

export function ClubMap(props: {
  boundary?: PlanGeometry['boundary'];
  areas: readonly PlanArea[];
  stands: readonly PlanStand[];
  /** What the picture shows, for screen readers (the lists on the page carry the detail). */
  label: string;
  /** Room kept clear for plates floating over the map, in px (or worked out from the map's size). */
  insets?: Partial<Insets> | ((size: Size) => Partial<Insets>);
  /** Hide the stands' name plates and the areas' names (the small maps beside a list). */
  compact?: boolean;
  /** The club's own map pack under the plan (null: none). */
  basemap?: BasemapPicture | null;
  /** Live USGS tiles of this basemap under the plan (over the pack, which shows if they cannot load). */
  live?: BasemapId | null;
  /** With `live`: the basemap switcher among the map's controls calls this. */
  onLiveChange?: (basemap: BasemapId) => void;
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
  className?: string;
  /** Plates floating over the map. */
  children?: ReactNode;
  /** Shown over the ground when there is nothing to draw yet (null: nothing, e.g. still loading). */
  empty?: MapEmpty | null;
  /**
   * Makes each stand a button (tap, Enter or Space) that calls this with it, e.g. to open its
   * details. Without it the stands are part of the picture.
   */
  onStandSelect?: (stand: PlanStand) => void;
  /** The stand whose details are open: its marker is drawn as the selected item. */
  selectedStandId?: string | null;
  /**
   * A stand and an area lit up from elsewhere (their row in a list beside the map): the stand's
   * marker is ringed and its name shows at any zoom; the area's outline is drawn solid.
   */
  hotStandId?: string | null;
  hotAreaId?: string | null;
  /** The pointer or focus reaching a stand on the map, and leaving it (null). With onStandSelect. */
  onStandHover?: (stand: PlanStand | null) => void;
  /** Makes each area's name a button that calls this with it (an admin edits the area). */
  onAreaSelect?: (area: PlanArea) => void;
  /** The pointer or focus reaching an area's name on the map, and leaving it. With onAreaSelect. */
  onAreaHover?: (area: PlanArea | null) => void;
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
}) {
  const box = useRef<HTMLDivElement>(null);
  const size = useElementSize(box, FALLBACK_SIZE);
  const { width, height } = size;
  const compact = props.compact ?? false;
  const interactive = props.interactive ?? false;
  const footer = (typeof props.footer === 'function' ? props.footer(size) : props.footer) ?? 0;
  const bounds = planBounds(props);
  // The layers the Layers popover shows (all of them until it hides one).
  const [shownLayers, setShownLayers] = useState<ShownLayers>({ stands: true, areas: true });
  const areas = shownLayers.areas ? props.areas : [];
  const stands = shownLayers.stands ? props.stands : [];
  // The plan fits clear of the icon stack and above the footer line.
  const given = typeof props.insets === 'function' ? props.insets(size) : props.insets;
  // (While editing the stack hides, and the plan and the cross centre in the whole width.)
  const stackRoom =
    interactive && !props.editing ? mapChrome.stack.button + 2 * mapChrome.inset : 0;
  const footerRoom = footer + mapChrome.footer.height + mapChrome.inset;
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
      : bounds
        ? viewProjection(
            (ownFit.current = fitOnce(ownFit.current, bounds, size, insets, fitRound)).view,
            width,
            height,
          )
        : interactive
          ? viewProjection(DEFAULT_VIEW, width, height)
          : null;
  shown.current = projection?.view ?? null;
  useEffect(() => {
    if (pin && !view && shown.current) setView(shown.current);
  }, [pin]);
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
  }, [focus?.key, focus?.top]);
  // The view a fit or focus asks for is drawn: it moves in an effect after the render that asked.
  const settled = (!fit || done.fit === fit.key) && (!focus || done.focus === focus.key);
  const frame = (): DOMRect | undefined => box.current?.getBoundingClientRect();
  // A compact map shows no names, but its stands close together still share a picker.
  const placed = projection
    ? mapLabels(
        stands,
        areas,
        projection,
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
  const live = props.live && projection ? liveBasemap(props.live, projection, width, height) : null;
  // The pack shows under live tiles of its own basemap only, so the credit is always one.
  const pack =
    props.basemap && (!props.live || props.basemap.basemap.id === props.live)
      ? props.basemap
      : null;
  // A light basemap (Topo's paper) needs the property line's stronger stroke.
  const light = (props.live ?? pack?.basemap.id) === 'topo';

  const move = (next: View) => {
    setPicking(null);
    setView(next);
  };
  const drag = useRef<{ x: number; y: number; from: View; moved: boolean } | null>(null);
  // The last tap on the ground, for a double tap (where, and when).
  const lastTap = useRef<{ at: [number, number]; time: number } | null>(null);
  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    if (!projection || (!interactive && !props.onMapClick)) return;
    if (e.button !== 0 || pinch.current) return;
    setLayersOpen(false);
    setPicking(null);
    drag.current = { x: e.clientX, y: e.clientY, from: projection.view, moved: false };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d || !interactive) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < TAP_SLOP) return;
    d.moved = true;
    moved();
    move(panView(d.from, dx, dy));
  };
  const onPointerUp = (e: PointerEvent<SVGSVGElement>) => {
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
    if (!(e.target as Element).closest('.plan__svg')) return; // the chrome takes its own taps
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
  const svg = useRef<SVGSVGElement>(null);
  const latest = useRef({ projection, width, height });
  latest.current = { projection, width, height };
  useEffect(() => {
    const element = svg.current;
    if (!interactive || !element) return;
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
  }, [interactive]);

  return (
    <div
      ref={box}
      className={cx(
        'plan',
        interactive && 'plan--interactive',
        moving && !props.pinned && 'plan--moving',
        props.covered && 'plan--covered',
        light && 'plan--light',
        props.className,
      )}
      // Focus reaching the chrome (Tab from the map) brings it back.
      onFocus={(e) => {
        if ((e.target as Element) !== svg.current) still();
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
      <svg
        ref={svg}
        className={cx('plan__svg', (interactive || props.onMapClick) && 'plan__svg--ground')}
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        data-zoom={projection?.view.zoom.toFixed(2)}
        data-settled={settled}
        aria-label={
          interactive
            ? `${props.label} Arrow keys move the map; plus and minus zoom in and out.`
            : props.label
        }
        {...(interactive
          ? { tabIndex: 0, onKeyDown, onPointerDown, onPointerMove, onPointerUp }
          : props.onMapClick
            ? { onPointerDown, onPointerUp }
            : {})}
        onPointerCancel={() => (drag.current = null)}
      >
        <rect className="plan__ground" width={width} height={height} />
        {projection ? (
          <Drawing
            {...props}
            areas={areas}
            stands={stands}
            labels={labels}
            basemap={pack}
            live={live}
            projection={projection}
            width={width}
            height={height}
            footer={footer}
          />
        ) : null}
      </svg>
      {/* Like the names they are: only those that show, clear of the stands (which sit above). */}
      {projection && props.onAreaSelect ? (
        <AreaButtons
          areas={areas}
          labels={labels.areas}
          width={width}
          height={height}
          onSelect={props.onAreaSelect}
          onHover={props.onAreaHover}
        />
      ) : null}
      {projection && props.onStandSelect ? (
        <StandButtons
          stands={stands}
          projection={projection}
          width={width}
          height={height}
          labels={labels.stands}
          groups={labels.groups}
          onSelect={props.onStandSelect}
          onPick={setPicking}
          selectedId={props.selectedStandId ?? null}
          hotId={props.hotStandId ?? null}
          onHover={props.onStandHover}
        />
      ) : null}
      {projection && props.onStandSelect && pickGroup && tapped ? (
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
      {projection && props.overlay
        ? props.overlay({
            projection,
            width,
            height,
            box: frame,
            cross: [
              (insets.left + width - insets.right) / 2,
              (insets.top + height - insets.bottom) / 2,
            ],
          })
        : null}
      {props.children}
      {interactive && projection && !props.editing ? (
        <MapStack
          live={props.live ?? null}
          onLiveChange={props.onLiveChange}
          onZoom={(delta) => move(zoomView(projection.view, delta, width, height))}
          onFit={
            bounds
              ? () => {
                  setFitRound((n) => n + 1);
                  setView(null);
                }
              : undefined
          }
          onLocate={(lon, lat) => move({ lon, lat, zoom: LOCATION_ZOOM })}
          shown={shownLayers}
          onShownChange={setShownLayers}
          open={layersOpen}
          onOpenChange={setLayersOpen}
        />
      ) : null}
      {/* After the plates, so its heading follows the page's own in the outline. */}
      {bounds || !props.empty ? null : <MapEmptyPlate {...props.empty} />}
    </div>
  );
}

/** Whether this browser can find where it is (none in tests or with location turned off). */
const canLocate = () => typeof navigator !== 'undefined' && 'geolocation' in navigator;

/**
 * The map's own controls (docs/DESIGN.md "Map chrome" 3): one stack of 48 px icon buttons at the
 * right edge, each with a name and a tooltip. Layers opens beside the stack (never over it): the
 * basemap, the stands' and areas' show and hide, and Fit property. Then, on a desktop, the split
 * zoom; then Find me (the admin's own location, used here only and never sent).
 */
function MapStack(props: {
  live: BasemapId | null;
  onLiveChange?: ((basemap: BasemapId) => void) | undefined;
  onZoom: (delta: number) => void;
  onFit?: (() => void) | undefined;
  onLocate: (lon: number, lat: number) => void;
  shown: ShownLayers;
  onShownChange: (shown: ShownLayers) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [locating, setLocating] = useState<'idle' | 'busy' | 'failed'>('idle');
  const locate = () => {
    setLocating('busy');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating('idle');
        props.onLocate(position.coords.longitude, position.coords.latitude);
      },
      () => setLocating('failed'),
      { maximumAge: 60_000, timeout: 15_000 },
    );
  };
  const toggle = (layer: keyof ShownLayers, label: string) => (
    <Switch
      label={label}
      checked={props.shown[layer]}
      onChange={(e) => props.onShownChange({ ...props.shown, [layer]: e.target.checked })}
    />
  );
  return (
    <div className="map-stack map-fade" role="group" aria-label="Map controls">
      <Popover
        label="Map layers"
        tooltip="Layers"
        trigger={<Layers size={sizes.icon} aria-hidden />}
        placement="left-start"
        className="map-stack__layers"
        triggerClassName="map-stack__button"
        panelClassName="map-layers"
        open={props.open}
        onOpenChange={props.onOpenChange}
      >
        {(close) => (
          <>
            {props.live && props.onLiveChange ? (
              <Segmented
                legend="Basemap"
                hideLegend
                block
                options={BASEMAP_IDS.map((id) => ({ value: id, label: BASEMAPS[id].label }))}
                value={props.live}
                onChange={props.onLiveChange}
              />
            ) : null}
            <div className="map-layers__switches">
              {toggle('stands', 'Stands')}
              {toggle('areas', 'Areas')}
            </div>
            {props.onFit ? (
              <Button
                size="sm"
                icon={Maximize}
                onClick={() => {
                  props.onFit!();
                  close();
                }}
              >
                Fit property
              </Button>
            ) : null}
          </>
        )}
      </Popover>
      <div className="map-stack__zoom" role="group" aria-label="Zoom">
        <Button size="sm" iconOnly label="Zoom in" icon={Plus} onClick={() => props.onZoom(1)} />
        <Button size="sm" iconOnly label="Zoom out" icon={Minus} onClick={() => props.onZoom(-1)} />
      </div>
      {canLocate() ? (
        <Button
          size="sm"
          iconOnly
          label="Find me"
          icon={LocateFixed}
          loading={locating === 'busy'}
          onClick={locate}
          className="map-stack__button"
        />
      ) : null}
      {locating === 'failed' ? (
        <p className="map-stack__note" role="status">
          Location is off for this site. Turn it on in the browser, or move the map by hand.
        </p>
      ) : null}
    </div>
  );
}

function MapEmptyPlate(props: MapEmpty) {
  return (
    <div className="plan__empty">
      <EmptyState
        icon={props.icon ?? MapPinOff}
        title={props.title}
        titleAs="h3"
        action={props.action}
      >
        {props.line}
      </EmptyState>
    </div>
  );
}

function Drawing(
  props: Omit<Parameters<typeof ClubMap>[0], 'live' | 'footer'> & {
    footer: number;
    labels: PlacedMapLabels;
    live: BasemapPicture | null;
    projection: Projection;
    width: number;
    height: number;
  },
) {
  const { projection, width, height } = props;
  const scale = scaleBar(projection.metresPerPx, SCALE_MAX_PX);
  const boundary = props.boundary ? polygonRings(props.boundary) : [];
  const basemap = props.basemap;
  const credit = props.live?.basemap.credit ?? basemap?.basemap.credit;
  return (
    <g aria-hidden="true">
      {/* The pack, else the grid (which shows wherever live tiles cannot load, e.g. offline). */}
      {basemap ? (
        <Basemap picture={basemap} projection={projection} />
      ) : (
        <Grid step={scale.px} origin={projection.project(0, 0)} width={width} height={height} />
      )}
      {props.live ? <Basemap picture={props.live} projection={projection} live /> : null}
      {props.areas.map((area) => (
        <path
          key={area.id}
          className={cx('plan__area', area.id === props.hotAreaId && 'plan__area--hot')}
          d={ringsPath(polygonRings(area.boundary), projection)}
        />
      ))}
      {boundary.length > 0 ? <PropertyLine d={ringsPath(boundary, projection)} /> : null}
      {/* The areas' names that show (none on a small map, which leaves names to the list beside
          it). Areas that open for editing are buttons, drawn on the layer above (AreaButtons). */}
      {props.onAreaSelect
        ? null
        : [...props.labels.areas].map(([id, label]) => {
            const [x, y] = middle(label.rect);
            return (
              <text
                key={id}
                className="plan__area-label"
                x={x.toFixed(1)}
                y={(y + LABEL_BASELINE).toFixed(1)}
                textAnchor="middle"
              >
                {label.text}
              </text>
            );
          })}
      {/* Stands that open their details are buttons, drawn on the layer above (StandButtons). */}
      {props.onStandSelect
        ? null
        : props.stands.map((stand) => (
            <Stand
              key={stand.id}
              stand={stand}
              at={projection.project(stand.lon, stand.lat)}
              label={props.labels.stands.get(stand.id)}
              hot={stand.id === props.hotStandId}
            />
          ))}
      {/* The footer line (docs/DESIGN.md "Map chrome" 6): the scale bar, its length and the credit,
          bottom left. A sheet over the map lifts it by --map-footer-lift (MapSheet sets it, live
          while dragging), so it rides the sheet's top with the clearance under it. */}
      <g
        transform={`translate(${mapChrome.inset} ${height - FOOTER_BASELINE})`}
        className="plan__footer map-fade"
      >
        <g className="plan__scale">
          <path className="plan__scale-bar" d={`M0 -8 V0 H${scale.px.toFixed(1)} V-8`} />
          <text className="plan__scale-label" x={scale.px + FOOTER_GAP.label} y={0}>
            {scale.label}
          </text>
        </g>
        {credit ? (
          <text
            className="plan__credit"
            x={
              scale.px +
              FOOTER_GAP.label +
              textWidth(scale.label, fontSize.mapLabelMin, fontWidth.markerDetail) +
              FOOTER_GAP.credit
            }
            y={0}
          >
            {credit}
          </text>
        ) : null}
      </g>
    </g>
  );
}

/**
 * The club's property line: the white line with its orange inner line, over a dark halo that
 * only shows on a light basemap (`.plan--light`, Topo), where the white alone would vanish.
 */
export function PropertyLine(props: { d: string }) {
  return (
    <>
      <path className="plan__line-halo" d={props.d} />
      <path className="plan__line" d={props.d} />
      <path className="plan__line-inner" d={props.d} />
    </>
  );
}

/** A basemap picture (the club's map pack, or live USGS tiles): each tile where it lies on the ground. */
function Basemap(props: { picture: BasemapPicture; projection: Projection; live?: boolean }) {
  return (
    <g className={cx('plan__basemap', props.live && 'plan__basemap--live')}>
      {props.picture.tiles.map((tile) => {
        const [west, south, east, north] = tile.bounds;
        const [x0, y0] = props.projection.project(west, north);
        const [x1, y1] = props.projection.project(east, south);
        return (
          <image
            key={tile.key}
            href={tile.href}
            x={x0}
            y={y0}
            // A hair over, so no seam shows between neighbouring tiles.
            width={x1 - x0 + 0.5}
            height={y1 - y0 + 0.5}
            preserveAspectRatio="none"
          />
        );
      })}
    </g>
  );
}

/** Faint lines one scale-bar length apart, so distance reads anywhere on the plan. */
function Grid(props: { step: number; origin: [number, number]; width: number; height: number }) {
  const { step, width, height } = props;
  if (!(step > 8)) return null;
  const offset = (o: number) => ((o % step) + step) % step;
  const xs: number[] = [];
  for (let x = offset(props.origin[0]); x < width; x += step) xs.push(x);
  const ys: number[] = [];
  for (let y = offset(props.origin[1]); y < height; y += step) ys.push(y);
  return (
    <path
      className="plan__grid"
      d={[
        ...xs.map((x) => `M${x.toFixed(1)} 0 V${height}`),
        ...ys.map((y) => `M0 ${y.toFixed(1)} H${width}`),
      ].join(' ')}
    />
  );
}

/**
 * The areas' names as buttons, on a layer over the picture (an admin opens an area to edit it):
 * each name sits where the plan puts it, over a 48 px tall target, and opens with a tap, Enter
 * or Space. The layer lets every other tap through to the map.
 */
function AreaButtons(props: {
  areas: readonly PlanArea[];
  /** Where each shown area's name is (`placeMapLabels`); the rest have no button on the map. */
  labels: PlacedMapLabels['areas'];
  width: number;
  height: number;
  onSelect: (area: PlanArea) => void;
  onHover?: ((area: PlanArea | null) => void) | undefined;
}) {
  const { width, height, onHover } = props;
  return (
    <svg
      className="plan__svg plan__stands"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="group"
      aria-label="Areas"
    >
      {props.areas.map((area) => {
        const label = props.labels.get(area.id);
        if (!label) return null;
        const [x, y] = middle(label.rect);
        const open = () => props.onSelect(area);
        const wide = Math.max(HIT, label.rect.width + 2 * PLATE_PAD);
        return (
          <g
            key={area.id}
            transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}
            className="plan__stand--button plan__area-button"
            role="button"
            tabIndex={0}
            aria-label={`${area.name}, area`}
            onClick={open}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' && e.key !== ' ') return;
              e.preventDefault();
              open();
            }}
            {...hoverHandlers(onHover, area)}
          >
            <rect
              className="plan__stand-hit"
              x={-wide / 2}
              y={-HIT / 2}
              width={wide}
              height={HIT}
              rx={radii.md}
            />
            <text className="plan__area-label" y={LABEL_BASELINE.toFixed(1)} textAnchor="middle">
              {label.text}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/**
 * The stands as buttons, on a layer over the picture (whose role="img" hides what is inside it
 * from screen readers). Each reads out its name, type and status, and opens with a tap, Enter or
 * Space; the layer lets every other tap through to the map. A tap on a stand close to others
 * (`standGroups`: their 48 px targets overlap) asks which one (`onPick`, StandPicker), so none
 * hides another; Enter, Space and a screen reader's click name the stand, and open it at once.
 */
function StandButtons(props: {
  stands: readonly PlanStand[];
  projection: Projection;
  width: number;
  height: number;
  labels: PlacedMapLabels['stands'];
  groups: PlacedMapLabels['groups'];
  onSelect: (stand: PlanStand) => void;
  onPick: (id: string) => void;
  selectedId: string | null;
  hotId: string | null;
  onHover?: ((stand: PlanStand | null) => void) | undefined;
}) {
  const { width, height } = props;
  return (
    <svg
      className="plan__svg plan__stands"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="group"
      aria-label="Stands"
    >
      {props.stands.map((stand) => {
        const open = () => props.onSelect(stand);
        // A pointer's click has a count (`detail`); a key's or a screen reader's has none.
        const onClick = (e: MouseEvent) =>
          props.groups.has(stand.id) && e.detail > 0 ? props.onPick(stand.id) : open();
        const onKeyDown = (e: KeyboardEvent) => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault(); // Space would scroll the page
          open();
        };
        return (
          <Stand
            key={stand.id}
            stand={stand}
            at={props.projection.project(stand.lon, stand.lat)}
            label={props.labels.get(stand.id)}
            button={{
              onClick,
              onKeyDown,
              selected: stand.id === props.selectedId,
              ...hoverHandlers(props.onHover, stand),
            }}
            hot={stand.id === props.hotId}
          />
        );
      })}
    </svg>
  );
}

/**
 * Which stand? The stands close together that a tap landed on (`standGroups`), one 48 px row
 * each with its icon, name and status; a row opens that stand. It floats beside the tapped
 * stand where there is room (the right first), else over it, and is centred on it up and down,
 * within the map's inset and above the bar along its bottom (`bottom`, the sheet's peek); with
 * more stands than fit, it scrolls. A tap on the map, a move or Esc closes it. Placed by custom
 * properties set from script (CSSOM), so the CSP needs no inline styles.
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
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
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
  useLayoutEffect(() => {
    const element = panel.current;
    if (!element) return;
    const tall = Math.min(element.offsetHeight, room);
    const top = Math.max(inset, Math.min(y - tall / 2, inset + room - tall));
    element.style.setProperty('--picker-left', `${left}px`);
    element.style.setProperty('--picker-top', `${top}px`);
    element.style.setProperty('--picker-room', `${Math.max(HIT, room)}px`);
  }, [left, y, room, props.stands.length]);
  // Focus moves into it, so Tab, Enter and a screen reader start at the first stand.
  useEffect(() => panel.current?.querySelector('button')?.focus(), []);
  return (
    <div ref={panel} className="stand-picker" role="dialog" aria-labelledby={titleId}>
      <p id={titleId} className="stand-picker__title">
        {STAND_PICKER.title}
      </p>
      {props.stands.map((stand) => (
        <Button
          key={stand.id}
          variant="tertiary"
          size="sm"
          block
          icon={standIcon(stand.type)}
          className={cx('stand-picker__row', !stand.active && 'stand-picker__row--closed')}
          aria-label={standSpoken(stand)}
          onClick={() => props.onSelect(stand)}
        >
          {stand.name}
        </Button>
      ))}
    </div>
  );
}

/** The pointer or focus reaching a stand or an area's name on the map, and leaving it. */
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
 * A stand: the 32 px rounded square with its type's icon (a 48 px target when it is a button)
 * and, where there is room (`label`), its name beside it: no box, 13 px semibold text on a
 * 2 px themed halo (mapChrome.labels), capped at 140 px. Open or Closed is read out with the
 * name and shown in the stand's details; a closed stand's icon and name are drawn quieter.
 */
function Stand(props: {
  stand: PlanStand;
  at: [number, number];
  /** Its name, where it shows (`placeMapLabels`); else an icon only. */
  label?: StandLabelLayout | undefined;
  /** A stand that opens its details (StandButtons). */
  button?: {
    onClick: (e: MouseEvent) => void;
    onKeyDown: (e: KeyboardEvent) => void;
    selected: boolean;
  } & HoverHandlers;
  /** Lit up from its row beside the map. */
  hot?: boolean;
}) {
  const { stand, button } = props;
  const { selected: _selected, ...handlers } = button ?? {};
  const [x, y] = props.at;
  const Icon = standIcon(stand.type);
  const label = props.label;
  return (
    <g
      transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}
      className={cx(
        'plan__stand',
        !stand.active && 'plan__stand--closed',
        button && 'plan__stand--button',
        button?.selected && 'plan__stand--selected',
        props.hot && 'plan__stand--hot',
      )}
      {...(button
        ? {
            role: 'button',
            tabIndex: 0,
            'aria-label': standSpoken(stand),
            'aria-haspopup': 'dialog' as const,
            ...handlers,
          }
        : {})}
    >
      {button ? (
        <rect
          className="plan__stand-hit"
          x={-HIT / 2}
          y={-HIT / 2}
          width={HIT}
          height={HIT}
          rx={radii.md}
        />
      ) : null}
      <rect
        className="plan__stand-box"
        x={-STAND / 2}
        y={-STAND / 2}
        width={STAND}
        height={STAND}
        rx={radii.standMarker}
      />
      <Icon x={-ICON / 2} y={-ICON / 2} size={ICON} className="plan__stand-icon" />
      {label ? (
        <text
          className={`plan__stand-label plan__stand-label--${label.side}`}
          x={(label.offset + LABEL.text.halo).toFixed(1)}
          y={LABEL_BASELINE.toFixed(1)}
          data-width={label.width.toFixed(1)}
        >
          {label.text}
        </text>
      ) : null}
    </g>
  );
}
