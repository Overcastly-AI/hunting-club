// Every style the app hands MapLibre Native (the maps, and the styles saved for offline
// downloads), checked as the phone's map reads them: valid against the style spec MapLibre React
// Native is built against, and nothing only maplibre-gl on the web draws (TestFlight 0.1.0 (9)).
import { THEME_NAMES } from '@huntclub/design/basemaps';
import {
  chooseMapStyle,
  DEFAULT_LAYER_CHOICES,
  DRAWN_OVERLAY_IDS,
  MAP_STYLES,
  serviceStyle,
  switchOverlay,
  TILE_SERVICES,
  type LayerChoices,
  type TileServiceId,
} from '@huntclub/shared';

import { mapLibreStyleSpec } from '../../test-utils/fakeMapLibre';
import { onBasemap } from '../../test-utils/mapFixtures';
import { mapStyle, type ClubPackLayer } from '../basemaps';

const PACK: ClubPackLayer = {
  packId: 'pack',
  bounds: [-84.2, 32.7, -84.1, 32.8],
  minZoom: 10,
  maxZoom: 16,
  // Its contours and public land saved with it: drawn within it from the phone.
  extracts: ['contours', 'publicLand'],
};

/** The source types MapLibre Native reads (no web-only kinds). */
const NATIVE_SOURCES = new Set(['vector', 'raster', 'raster-dem', 'geojson', 'image']);

/**
 * The layer types the app may hand MapLibre Native (the spec also has web-only ones, such as
 * color-relief). Which source each reads (a raster never from raster-dem) the spec checks.
 */
const NATIVE_LAYERS = new Set([
  'background',
  'raster',
  'hillshade',
  'fill',
  'line',
  'symbol',
  'circle',
]);

/** Root keys MapLibre Native has no part of: the web's 3D terrain, sky, fog and projection. */
const WEB_ONLY_ROOT_KEYS = ['terrain', 'sky', 'projection'];

type Style = {
  sources: Record<string, { type: string }>;
  layers: { id: string; type: string }[];
} & Record<string, unknown>;

/** What is wrong with a style on the phone (empty when nothing is). */
function nativeProblems(input: unknown): string[] {
  const style = input as Style;
  const problems = mapLibreStyleSpec
    .validateStyleMin(style as never)
    .map((error) => `spec: ${error.message}`);
  for (const key of WEB_ONLY_ROOT_KEYS) if (key in style) problems.push(`web only: ${key}`);
  for (const [id, source] of Object.entries(style.sources))
    if (!NATIVE_SOURCES.has(source.type)) problems.push(`source ${id}: ${source.type}`);
  for (const layer of style.layers)
    if (!NATIVE_LAYERS.has(layer.type)) problems.push(`layer ${layer.id}: ${layer.type}`);
  return problems;
}

/** Each style's layer choices: as the picker gives it, each overlay on alone, and every one on. */
function choicesOf(entryId: (typeof MAP_STYLES)[number]['id']): [string, LayerChoices][] {
  const chosen = chooseMapStyle(DEFAULT_LAYER_CHOICES, entryId);
  const allOn = DRAWN_OVERLAY_IDS.reduce((c, id) => switchOverlay(c, id, true), chosen);
  return [
    ['as picked', chosen],
    ...DRAWN_OVERLAY_IDS.map((id): [string, LayerChoices] => [
      `${id} on`,
      switchOverlay(chosen, id, true),
    ]),
    ['every overlay on', allOn],
  ];
}

describe("the app's map styles on MapLibre Native", () => {
  const cases = MAP_STYLES.flatMap((entry) =>
    THEME_NAMES.flatMap((theme) =>
      choicesOf(entry.id).flatMap(([what, choices]) =>
        [undefined, PACK].map(
          (pack) =>
            [
              `${entry.id}, ${theme} app, ${what}${pack ? ', club pack' : ''}`,
              choices,
              theme,
              pack,
            ] as const,
        ),
      ),
    ),
  );

  it.each(cases)('%s', (_name, choices, theme, pack) => {
    expect(nativeProblems(mapStyle(choices, pack && onBasemap(pack), theme))).toEqual([]);
  });

  it('saves each download with a style the phone reads', () => {
    const saved = (Object.keys(TILE_SERVICES) as TileServiceId[]).filter(
      (id) => TILE_SERVICES[id].kind === 'cached',
    );
    expect(saved.length).toBeGreaterThan(0);
    for (const id of saved) expect([id, nativeProblems(serviceStyle(id))]).toEqual([id, []]);
  });

  it('catches what the phone cannot draw', () => {
    const good = mapStyle(DEFAULT_LAYER_CHOICES) as unknown as Style;
    const dem = Object.entries(good.sources).find(([, s]) => s.type === 'raster-dem')![0];
    const problems = nativeProblems({
      ...good,
      sky: {},
      layers: [...good.layers, { id: 'grain', type: 'raster', source: dem }],
    });
    expect(problems).toContain('web only: sky');
    expect(problems.join('\n')).toMatch(/raster-dem source can only be used with layer type/);
  });
});
