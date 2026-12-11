import { DEFAULT_LAYER_CHOICES, HOUR_MS, MINUTE_MS, untilSunset } from '@huntclub/shared';
import type { MapBottomSheetProps } from '../map/components/MapBottomSheet';
import type { MapPack } from '../map/mapPacks';
import type { MapNode } from '../map/meshMapData';
import type { HunterOnMap, OpenStandOnMap } from '../map/types';

type SheetCommon = Omit<
  Extract<MapBottomSheetProps, { state: 'notCheckedIn' }>,
  'state' | 'onCheckIn'
>;

export const NOW = Date.UTC(2026, 10, 26, 12, 0, 0);

/** A radio node DB (node number to record), the shape MeshClient.nodes has. */
export const nodeDb = (nodes: readonly MapNode[]): ReadonlyMap<number, MapNode> =>
  new Map(nodes.map((n) => [n.num, n]));

/** A hunter heard `minutesAgo` before NOW; override any field. */
export function hunterFixture(
  minutesAgo: number,
  overrides: Partial<HunterOnMap> = {},
): HunterOnMap {
  return {
    id: 'node-1',
    displayName: 'Dale',
    initials: 'DM',
    position: { lat: 40.79, lon: -77.86 },
    heardAt: NOW - minutesAgo * MINUTE_MS,
    place: { kind: 'stand', name: 'Creek Stand' },
    ...overrides,
  };
}

export const openStandFixture: OpenStandOnMap = {
  id: 'stand-ridge',
  name: 'Ridge Stand',
  type: 'ladder',
  position: { lat: 40.8, lon: -77.85 },
};

/** "Sunset in 2h 14m", counted from NOW. */
export const UNTIL_SUNSET_FIXTURE = untilSunset(new Date(NOW + 2 * HOUR_MS + 14 * MINUTE_MS), NOW);

/** The props every MapBottomSheet takes, for a 390 x 701 map; override any. */
export function sheetFixture(overrides: Partial<SheetCommon> = {}): SheetCommon {
  return {
    mapTop: 47,
    mapHeight: 701,
    mapLeft: 0,
    mapWidth: 390,
    title: 'Pine Ridge Hunt Club',
    detent: 'peek',
    onDetent: jest.fn(),
    measuredPeek: 0,
    onMeasuredPeek: jest.fn(),
    reduceMotion: true,
    audience: 'party',
    onAskForHand: jest.fn(),
    onLogHarvest: jest.fn(),
    nearestStand: null,
    onShowStand: jest.fn(),
    hunters: [],
    onShowHunter: jest.fn(),
    now: NOW,
    ...overrides,
  };
}

/** The Map layers sheet's props for its layers, as a fresh install opens it (thumbnails over the US). */
export const layersSheetChoices = () => ({
  choices: DEFAULT_LAYER_CHOICES,
  onChoicesChange: jest.fn(),
  onShowLegend: jest.fn(),
});

/** The Map layers sheet's Saved on this phone actions (download, delete, retry), as mocks. */
export const layersSheetSaving = () => ({
  onDownload: jest.fn(),
  onDelete: jest.fn(),
  onRetry: jest.fn(async (_id: string) => undefined),
});

/** A downloaded area `id` in `status` ("Zone a"), saved at NOW when complete. */
export const mapPackFixture = (id: string, status: MapPack['status']): MapPack => ({
  id,
  name: `Zone ${id}`,
  bounds: [-94.1, 45.9, -93.9, 46.1],
  minZoom: 10,
  maxZoom: 16,
  source: 'usgs-topo',
  sizeBytes: 12_000_000,
  tileCount: 400,
  status,
  createdAt: NOW,
  downloadedAt: status === 'complete' ? NOW : null,
});
