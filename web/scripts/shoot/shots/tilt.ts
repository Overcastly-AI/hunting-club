// The 3D and map style shots.
import { CLUB_MAP_LAYER_CHOICES, MAP_STYLES, isMapStyleChosen } from '@huntclub/shared';
import {
  AT_CHEAHA,
  atCheaha,
  chooseStyle,
  drawnAfter,
  publicLandOn,
  settle,
  tilt3d,
} from '../mapActions';
import { type Page, type Shot } from '../types';
import { TILT_ONLY, TILT_VIEWPORTS } from '../viewports';

// 3D: Cheaha flat and tilted, and the demo club's own property tilted (MapLibre draws it); and
// Cheaha flat in Topo and Night Scout. Public land at Cheaha: Talladega National Forest
// (federal) round Cheaha State Park (state), from our PAD-US archive on the tile host.
export const TILT_SHOTS: readonly Shot[] = (
  [
    ['3d-cheaha-flat', atCheaha, AT_CHEAHA],
    [
      'public-land-cheaha',
      async (page: Page) => {
        await atCheaha(page);
        await drawnAfter(page, () => publicLandOn(page));
        await settle(page);
      },
      AT_CHEAHA,
    ],
    ['3d-cheaha-tilted', async (page: Page) => (await atCheaha(page), tilt3d(page)), AT_CHEAHA],
    ['3d-club-tilted', tilt3d, undefined],
    // The paper styles at Cheaha, picked by name in Layers (Topo follows the page's theme).
    ...(['Topo', 'Night Scout'] as const).map(
      (label) =>
        [
          `style-cheaha-${label.toLowerCase().replace(' ', '-')}`,
          async (page: Page) => {
            await atCheaha(page);
            await drawnAfter(page, () => chooseStyle(label)(page));
            await settle(page);
          },
          AT_CHEAHA,
        ] as const,
    ),
    // Every style in the picker over the sample club (flat farmland: Night Scout's ground and
    // the club's marks in the style's own theme, UI Director's re-review 2026-12-06).
    ...MAP_STYLES.map(
      (style) =>
        [
          `style-club-${style.id}`,
          async (page: Page) => {
            // The club map opens on its default style: nothing to pick (nor to redraw).
            if (!isMapStyleChosen(CLUB_MAP_LAYER_CHOICES, style))
              await drawnAfter(page, () => chooseStyle(style.label)(page));
            await settle(page);
          },
          undefined,
        ] as const,
    ),
  ] as const
).map(([name, act, geolocation]): Shot => ({
  name,
  scenario: 'trial',
  hash: '#/club',
  act,
  viewports: TILT_VIEWPORTS,
  only: TILT_ONLY,
  ...(geolocation ? { geolocation } : {}),
}));
