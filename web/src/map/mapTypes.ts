// The club plan's shapes as ClubMap and the layers drawn over it take them.
import { type StandType, type Polygon } from '@huntclub/shared';
import { type LucideIcon } from 'lucide-react';
import { type ReactNode } from 'react';
import { type Projection } from './plan';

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
