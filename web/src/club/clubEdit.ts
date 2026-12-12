import {
  type DrawState,
  type Property,
  type Stand,
  type StandDraft,
  type StandLift,
  type Zone,
} from '@huntclub/shared';

export const lonLatOf = (p: { lon: number; lat: number }): [number, number] => [p.lon, p.lat];

/**
 * What an admin is changing on the map: a property (new or saved: its name, deeded acres and
 * line), a zone (new or saved), a stand, or a stand picked up with its menu's Move.
 */
export type Edit =
  | {
      kind: 'property';
      property: Property | null;
      name: string;
      acres: string;
      draw: DrawState;
      error: string | null;
    }
  | { kind: 'zone'; zone: Zone | null; name: string; draw: DrawState; error: string | null }
  | { kind: 'stand'; stand: Stand | null; draft: StandDraft }
  | { kind: 'move'; stand: Stand; lift: StandLift };
