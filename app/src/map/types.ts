import type { LatLon, SignalInput } from '@huntclub/mesh';
import type { StandType } from '@huntclub/shared';

/**
 * Map-facing view model. The map renders these; it does not know about the
 * radio. `buildMapData` (meshMapData.ts) fills them from @huntclub/mesh nodes
 * and @huntclub/core check-ins.
 */

type Place<K extends 'stand' | 'zone' | 'spot' | 'moving', Fields> = { kind: K } & Fields;

/** Where a hunter is hunting, as other hunters see it; one variant per check-in mode. */
export type HunterPlace =
  | Place<'stand', { name: string }>
  | Place<'zone', { name: string }>
  | Place<'spot', { name?: string }>
  | Place<'moving', { zoneName?: string }>;

/** Another hunter's last known position. */
export type HunterOnMap = {
  /** Stable key, for example the radio node ID. */
  id: string;
  displayName: string;
  initials: string;
  position: LatLon;
  /** When the position was heard, ms since the Unix epoch (radio/GPS time preferred). */
  heardAt: number;
  place: HunterPlace;
  /** How well our radio hears theirs (its node DB record); read with readSignal at render time. */
  signal?: SignalInput;
};

/**
 * Another hunter checked in sharing zone only (Location privacy): never a point, only the
 * property and zone they are in, in words ("Zone 3", "On the property", "Off the property").
 */
export type ZoneOnlyHunter = {
  id: string;
  displayName: string;
  initials: string;
  /** Their zone and property (mesh ids): the map shades the zone as occupied. */
  zoneId?: number;
  propertyId?: number;
  /** Where they are, in words. */
  where: string;
  /** When this phone last heard their zone (ms): zone freshness (ZONE_FRESHNESS_THRESHOLDS_MS). */
  heardAt: number;
  signal?: SignalInput;
};

/** A club stand nobody is checked in to. */
export type OpenStandOnMap = {
  id: string;
  name: string;
  /** Unknown for a stand heard only over the mesh: its marker is a pin (StandSquare). */
  type?: StandType;
  position: LatLon;
};

/** What the mesh status line shows. */
export type MeshStatus = {
  /** Whether this phone has a radio connected over Bluetooth. */
  radioConnected: boolean;
  /** Radios heard recently, not counting your own. */
  radioCount: number;
  /** When any radio was last heard, ms since the Unix epoch; null if never. */
  lastHeardAt: number | null;
};

/** Everything the map draws apart from the basemap and your own position. */
export type MapData = {
  hunters: readonly HunterOnMap[];
  /** Hunters sharing zone only: listed in Out now and shading their zone, never a dot. */
  zoneOnly?: readonly ZoneOnlyHunter[];
  openStands: readonly OpenStandOnMap[];
  mesh: MeshStatus;
};
