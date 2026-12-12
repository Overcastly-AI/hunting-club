import { mapChrome, uiRadius, type StandLabelLayout } from '@huntclub/design';
import { STAND_STATUS_LABELS, STAND_TYPE_LABELS, type StandType } from '@huntclub/shared';
import { cn } from '@huntclub/ui/lib/utils';
import { type KeyboardEvent, type MouseEvent } from 'react';
import { standIcon } from '../components/standIcons';
import { haloText } from './classes';
import { MAP_SLOTS } from './slots';
import { type PlanStand } from './mapTypes';
import { LABEL, LABEL_BASELINE } from './mapLabels';
import { TargetHit, mapTarget, type HoverHandlers } from './mapTargets';

/** A stand's box and its type icon (mapChrome.markers: 28 and 16). */
const STAND = mapChrome.markers.stand.size;
/** The selected or lit-up stand's `primary` ring, this far outside its box (spec 1.4). */
const RING_GAP = 2;
const RING_WIDTH = mapChrome.markers.selectedRing;
/** A stand picked up to move is drawn this much larger (mapChrome.markers.lifted). */
export const LIFTED = `scale(${mapChrome.markers.lifted.scale})`;

const ICON = mapChrome.markers.stand.icon;

/** A stand as read out: its name first (what a voice-control user says), its status and type. */
export const standSpoken = (stand: PlanStand) =>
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

interface StandProps {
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
}

/**
 * A stand: its marker (a 48 px target when it is a button) and, where there is room (`label`),
 * its name beside it: no box, 13 px semibold text on the map's halo (mapChrome.labels), capped
 * at 140 px. Open or Closed is read out with the name and shown in the stand's details.
 */
export function Stand(props: StandProps) {
  const { stand, button } = props;
  const { selected, ...handlers } = button ?? {};
  const [x, y] = props.at;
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
      {props.label ? <StandName label={props.label} closed={!stand.active} /> : null}
    </g>
  );
}

/** A stand's name beside its marker: 13 px semibold on the map's halo, quieter when closed. */
function StandName(props: { label: StandLabelLayout; closed: boolean }) {
  const { label } = props;
  return (
    <text
      data-slot={MAP_SLOTS.standLabel}
      data-side={label.side}
      className={cn(
        haloText,
        'pointer-events-none text-map-label',
        props.closed && 'fill-(--map-style-quiet)',
      )}
      x={(label.offset + LABEL.text.halo).toFixed(1)}
      y={(label.dy + LABEL_BASELINE).toFixed(1)}
      data-width={label.width.toFixed(1)}
    >
      {label.text}
    </text>
  );
}
