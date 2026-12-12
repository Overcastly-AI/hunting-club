// ClubMap's own numbers and pure helpers: its padding, its fit, and a pointer's place on it.
import { EDIT_PADDING, mapChrome, space } from '@huntclub/design';
import { type Bounds } from '@huntclub/shared';
import { type Size } from '../components/useElementSize';
import { type ReadyPack } from './packProtocol';
import { fitView, type Insets, type View } from './plan';
import { type PlanProperty } from './mapTypes';

/** Until the box is measured (and in tests): a desktop map's size. */
export const FALLBACK_SIZE = { width: 960, height: 640 };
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

/**
 * The room the plan fits in: the caller's insets (else EDGE), clear of the icon stack (`stack`;
 * while editing it hides, and the plan and the cross centre in the whole width) and above the
 * footer line (`footerRoom`).
 */
export function openInsets(
  given: Partial<Insets> | undefined,
  stack: boolean,
  footerRoom: number,
): Insets {
  const stackRoom = stack ? mapChrome.stack.button + 2 * mapChrome.inset : 0;
  return {
    top: given?.top ?? EDGE,
    right: Math.max(given?.right ?? EDGE, stackRoom),
    left: given?.left ?? EDGE,
    bottom: Math.max(given?.bottom ?? EDGE, footerRoom),
  };
}

/** Arrow keys move the map this many px (ten times that with Shift). */
export const KEY_PAN_PX = 64;
/** One wheel notch (100 px of scroll) zooms this many levels. */
export const WHEEL_ZOOM_PER_PX = 1 / 200;
export const GESTURES = mapChrome.gestures;

/** No club map pack under the plan. */
export const NO_PACKS: readonly ReadyPack[] = [];
/** A club with no property yet. */
export const NO_PROPERTIES: readonly PlanProperty[] = [];

/** The plan's own fit, and the map size and bounds it was made for. */
export interface OwnFit {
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

/** A pointer's position in the map's own px. */
export const mapPoint = (box: DOMRect | undefined, e: { clientX: number; clientY: number }) =>
  [e.clientX - (box?.left ?? 0), e.clientY - (box?.top ?? 0)] as [number, number];
