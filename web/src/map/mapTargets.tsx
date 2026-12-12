// What makes a mark on the map a target: its 48 px hit square, focus ring and hover.
import { sizes, uiRadius } from '@huntclub/design';
import { MAP_SLOTS } from './slots';

/** A stand that opens its details is tapped over a 48 px square around the marker. */
export const HIT = sizes.minTapTarget;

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

/** The pointer or focus reaching a stand or a zone's name on the map, and leaving it. */
export type HoverHandlers = Partial<
  Record<'onPointerEnter' | 'onPointerLeave' | 'onFocus' | 'onBlur', () => void>
>;
export function hoverHandlers<T>(
  onHover: ((item: T | null) => void) | undefined,
  item: T,
): HoverHandlers {
  if (!onHover) return {};
  const on = () => onHover(item);
  const off = () => onHover(null);
  return { onPointerEnter: on, onPointerLeave: off, onFocus: on, onBlur: off };
}
