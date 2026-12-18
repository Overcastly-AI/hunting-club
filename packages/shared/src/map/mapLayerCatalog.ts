// Every layer in the catalog (mapLayers.ts): the basemaps, the drawn and club overlays, and
// MAP_LAYERS, the one list both pickers render from.

import { APP_NAME } from '../app';
import { PUBLIC_LAND_CLASSES, publicLand } from '@huntclub/design/publicLand';
import { TILE_SERVICES } from '../tiles/maps';
import { PADUS_RELEASE, PUBLIC_LAND_MANAGERS } from './publicLand';

import {
  CLUB_SOURCE,
  DRAWN_OVERLAY_IDS,
  type DrawnOverlayId,
  ELEVATION_INFO_SOURCE,
  type LayerLegend,
  MAP_LAYER_GROUPS,
  type MapLayer,
  OPENSTREETMAP_INFO_SOURCE,
  OVERLAY_IDS,
  OVERLAY_SERVICES,
  type OverlayId,
  type OverlayLayer,
} from './mapLayerTypes';
import { BASEMAP_LAYERS } from './basemapLayers';

type DrawnOverlayEntry = Pick<
  OverlayLayer,
  'group' | 'label' | 'sourceLine' | 'info' | 'vintage' | 'icon' | 'defaultOpacity'
> &
  Partial<Pick<OverlayLayer, 'legend'>>;

/**
 * Public land's legend: the classes the style draws PAD-US's manager types in (publicLand.ts
 * PUBLIC_LAND_MANAGERS, mapStyle.ts), each its palette colour (@huntclub/design publicLand) and its name,
 * in the order a hunter looks: federal, state, local and tribal ground, then conservation land,
 * then other or unknown. Six classes, far apart for every kind of colour vision, and named in
 * words, so colour is never the only cue.
 */
const PUBLIC_LAND_LEGEND: LayerLegend = {
  stops: PUBLIC_LAND_CLASSES.map((id) => ({
    label: PUBLIC_LAND_MANAGERS[id].label,
    color: publicLand.colors[id],
  })),
  note: 'Not a right to hunt',
};

/**
 * The drawn overlays' own words; the rest comes from the tile service each reads: a cached one is
 * saved on the phone with a download, an archive of ours is live only (with no signal, its row
 * says Needs signal).
 */
const DRAWN_OVERLAYS: Record<DrawnOverlayId, DrawnOverlayEntry> = {
  publicLand: {
    group: 'hunting',
    label: TILE_SERVICES.publicLand.label,
    icon: 'Trees',
    sourceLine: 'USGS PAD-US',
    info: {
      shows:
        'Land owned by federal, state and local agencies, tribes and conservation groups, shaded by who manages it.',
      why: 'Find public ground near you and where it meets private land, then look up the rules of the agency that manages it.',
      source: `USGS Gap Analysis Project, ${PADUS_RELEASE.name} (public domain), tiled by ${APP_NAME}`,
      accuracy:
        "Lines come from each agency and can be off by tens of feet or more; small tracts and easements may be missing. The access categories are approximate, and many local parks are unreviewed. Shading does not mean you may hunt there: check the managing agency's rules.",
    },
    vintage: `${PADUS_RELEASE.name}, published ${PADUS_RELEASE.published}`,
    defaultOpacity: 'medium',
    legend: PUBLIC_LAND_LEGEND,
  },
  hillshade: {
    group: 'terrain',
    label: 'Hillshade',
    icon: 'Mountain',
    sourceLine: 'USGS 3D Elevation Program',
    info: {
      shows: 'The ground lit from the northwest, so ridges, benches, draws and saddles stand out.',
      why: 'See where the ground funnels deer and where a bench or saddle hides under the timber.',
      source: ELEVATION_INFO_SOURCE,
      accuracy: 'Drawn from about 10 m elevation across the US. Closer in, it is enlarged.',
    },
    vintage: 'USGS 3D Elevation Program, as the AWS Terrain Tiles hold it',
    // Full: the presets' own strength, so switching it on is never fainter (UI Director 12-06).
    defaultOpacity: 'full',
  },
  water: {
    group: 'hunting',
    label: 'Water',
    icon: 'Droplets',
    sourceLine: 'OpenStreetMap',
    info: {
      shows: 'Creeks, rivers, ponds, lakes and wetlands in blue, with their names.',
      why: 'Find water, crossings and the wet ground deer bed beside, and plan around them.',
      source: OPENSTREETMAP_INFO_SOURCE,
      accuracy:
        'As OpenStreetMap volunteers mapped it, often from the USGS hydrography. Small creeks may be missing or run dry.',
    },
    vintage: 'OpenStreetMap, rebuilt every week',
    defaultOpacity: 'full',
  },
  contours: {
    group: 'terrain',
    label: TILE_SERVICES.contours.label,
    icon: 'Spline',
    sourceLine: 'USGS 3D Elevation Program',
    info: {
      shows:
        "Lines of equal height every 40 ft, with a heavier line and its elevation every 200 ft (2,200'). Zoomed in close, every 20 ft and 100 ft. Closer together where it is steep.",
      why: 'Read ridges, saddles and draws, and plan a walk in that keeps the wind and the climb right.',
      source: `USGS 3D Elevation Program, from the AWS Terrain Tiles (Tilezen); the lines drawn by ${APP_NAME}`,
      accuracy:
        'Drawn from about 10 m elevation, so a small rise or ditch may not show. They need signal on the phone, and show once the map is zoomed in to about a county.',
    },
    vintage:
      'USGS 3D Elevation Program, as the AWS Terrain Tiles hold it; lines drawn December 2026',
    defaultOpacity: 'full',
  },
  labels: {
    group: 'hunting',
    label: 'Places and boundaries',
    icon: 'MapPin',
    sourceLine: 'OpenStreetMap',
    info: {
      shows:
        'State and county lines, park and forest edges, and the names of towns, places, peaks and points of interest.',
      why: 'Find your land on the aerial: the county, the nearest town, then the roads to it.',
      source: OPENSTREETMAP_INFO_SOURCE,
      accuracy:
        'County lines and park or forest edges are not property lines, and a forest edge is no sign of public land: Public land is.',
    },
    vintage: 'OpenStreetMap, rebuilt every week',
    defaultOpacity: 'full',
  },
  roads: {
    group: 'hunting',
    label: 'Roads and trails',
    icon: 'Route',
    sourceLine: 'OpenStreetMap',
    info: {
      shows: 'Roads, 4WD and logging tracks and trails with their names, trails dashed.',
      why: 'Find the way in and out, and where other people will be.',
      source: OPENSTREETMAP_INFO_SOURCE,
      accuracy:
        'As OpenStreetMap volunteers mapped them. A road shown may be gated or closed, and is no right to cross private land.',
    },
    vintage: 'OpenStreetMap, rebuilt every week',
    defaultOpacity: 'full',
  },
};

function drawnOverlays(): Record<DrawnOverlayId, OverlayLayer> {
  const entry = (id: DrawnOverlayId): OverlayLayer => {
    const service = TILE_SERVICES[OVERLAY_SERVICES[id]];
    const { legend = null, ...words } = DRAWN_OVERLAYS[id];
    return {
      kind: 'overlay',
      id,
      ...words,
      offline: service.kind === 'cached' ? 'pack' : 'club-pack',
      plan: 'free',
      attribution: service.attribution,
      web: true,
      defaultOn: false,
      legend,
    };
  };
  return Object.fromEntries(DRAWN_OVERLAY_IDS.map((id) => [id, entry(id)])) as Record<
    DrawnOverlayId,
    OverlayLayer
  >;
}

/** What the map draws over the basemap, each switched on and off. */
export const OVERLAY_LAYERS: Record<OverlayId, OverlayLayer> = {
  stands: {
    kind: 'overlay',
    id: 'stands',
    icon: 'LadderStand',
    group: 'club',
    label: 'Stands',
    sourceLine: 'Your club or party',
    info: {
      shows: 'Each stand, blind and spot your club or party has placed, and who is in it.',
      why: 'Pick an open stand and see which ones are taken before you walk in.',
      source: CLUB_SOURCE,
      accuracy:
        'Where the stand was placed: as close as the phone that placed it, often 5 to 15 m.',
    },
    vintage: 'Live over the mesh',
    offline: 'on-device',
    plan: 'free',
    attribution: null,
    web: true,
    defaultOn: true,
    defaultOpacity: null,
    legend: null,
  },
  // The club's zones. Its id stays `areas` (from when zones were areas): the hunter's saved
  // layer choices are keyed by it.
  areas: {
    kind: 'overlay',
    id: 'areas',
    icon: 'Pentagon',
    group: 'club',
    label: 'Club zones',
    sourceLine: CLUB_SOURCE,
    info: {
      shows: "The club's named zones, dashed, with their names.",
      why: 'Know which zone you are in and where the others are hunting.',
      source: CLUB_SOURCE,
      accuracy: 'As the club drew them. They are not survey lines.',
    },
    vintage: 'As the club last saved them',
    offline: 'on-device',
    plan: 'club',
    attribution: null,
    web: true,
    defaultOn: true,
    defaultOpacity: 'full',
    legend: null,
  },
  hunters: {
    kind: 'overlay',
    id: 'hunters',
    icon: 'Users',
    group: 'club',
    label: 'Hunters checked in',
    sourceLine: 'Over the mesh',
    info: {
      shows: 'Everyone checked in, with how long ago each was heard.',
      why: 'Know where the others are before you move or shoot.',
      source: 'Your party or club, by radio',
      accuracy: "As close as each hunter's phone, often 5 to 15 m. Older positions fade.",
    },
    vintage: 'Live over the mesh',
    offline: 'on-device',
    plan: 'free',
    attribution: null,
    web: false,
    defaultOn: true,
    defaultOpacity: null,
    legend: null,
  },
  scent: {
    kind: 'overlay',
    id: 'scent',
    icon: 'Wind',
    group: 'weather',
    label: 'Wind and your scent',
    sourceLine: 'National Weather Service',
    info: {
      shows: 'Where the wind is carrying your scent, as a cone from where you are.',
      why: 'Keep your scent off where the deer will come from.',
      source: 'NOAA National Weather Service forecast (public domain)',
      accuracy: 'The forecast wind for your spot. Wind in timber and draws swirls.',
    },
    vintage: 'The latest forecast, kept on the phone for when signal drops',
    offline: 'on-device',
    plan: 'free',
    attribution: null,
    web: false,
    defaultOn: true,
    defaultOpacity: null,
    legend: null,
  },
  ...drawnOverlays(),
};

const byGroup = (a: MapLayer, b: MapLayer) =>
  MAP_LAYER_GROUPS.indexOf(a.group) - MAP_LAYER_GROUPS.indexOf(b.group);

/** Every layer, in the picker's group order. */
export const MAP_LAYERS: readonly MapLayer[] = [
  ...Object.values(BASEMAP_LAYERS),
  ...OVERLAY_IDS.map((id) => OVERLAY_LAYERS[id]),
].sort(byGroup);
