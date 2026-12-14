import { mapChrome, space, STAND_PICKER } from '@huntclub/design';
import { Button } from '@huntclub/ui/components/button';
import { focusOnArrival } from '@huntclub/ui/lib/focus';
import { hudSurface } from '@huntclub/ui/lib/styles';
import { cn } from '@huntclub/ui/lib/utils';
import {
  Children,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { standIcon } from '../components/standIcons';
import { MAP_SLOTS } from './slots';
import { type PlanStand } from './mapTypes';
import { HIT } from './mapTargets';
import { standSpoken } from './StandMarker';

/** The gap between a tapped stand's 48 px target and the picker of the stands close to it. */
const PICKER_GAP = space[1];

interface FloatBesideProps {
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
}

/**
 * A plate (a dialog) floating beside a stand (StandPicker, StandMenu): beside it where there is room (the
 * right first), else over it, and centred on it up and down, within the map's inset and above
 * the bar along its bottom (`bottom`, the sheet's peek); with more than fits, it scrolls. Placed
 * by custom properties set from script (CSSOM), so the CSP needs no inline styles. A modal
 * dialog (useFloatFocus): focus moves into it and Tab stays in it, and it goes back to the stand
 * that opened it once it closes.
 */
export function FloatBeside(props: FloatBesideProps) {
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
  useFloatFocus(panel);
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
  return (
    <div
      ref={panel}
      data-slot={props.slot}
      role="dialog"
      aria-modal="true"
      onKeyDown={keepTabInside}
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
 * A floating plate's focus, as lib/modal gives a dialog's: on open, its first button (so Tab, Enter
 * and a screen reader start there); on close (Esc, a tap on the map, a stand picked), back to the
 * control that had it, the stand that opened it (audit 2026-12-13), unless focus has moved on to
 * something else by then (a sheet the pick opened).
 */
function useFloatFocus(panel: { current: HTMLDivElement | null }) {
  useEffect(() => {
    const plate = panel.current;
    const active = document.activeElement;
    const opener = active instanceof HTMLElement || active instanceof SVGElement ? active : null;
    plate?.querySelector('button')?.focus();
    return () => {
      const now = document.activeElement;
      const lost = !now || now === document.body || !!plate?.contains(now);
      if (lost && opener?.isConnected) focusOnArrival(opener);
    };
  }, [panel]);
}

/** Tab and Shift+Tab come round inside the plate (it is modal) instead of leaving it. */
function keepTabInside(e: KeyboardEvent<HTMLDivElement>) {
  if (e.key !== 'Tab') return;
  const controls = [...e.currentTarget.querySelectorAll('button')].filter((b) => !b.disabled);
  const [first, last] = [controls[0], controls.at(-1)];
  const edge = e.shiftKey ? first : last;
  if (!edge || document.activeElement !== edge) return;
  e.preventDefault();
  (e.shiftKey ? last : first)?.focus();
}

/**
 * Which stand? The stands close together that a tap landed on (`standGroups`), one 48 px row
 * each with its icon, name and status, floating beside the tapped stand (FloatBeside); a row
 * opens that stand. A tap on the map, a move or Esc closes it.
 */
export function StandPicker(props: {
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
