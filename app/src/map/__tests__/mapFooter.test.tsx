// The map's footer line (UI Director's review, 2026-12-10, as on the web): the scale bar and its
// length on the map picture's translucent backing, the credit on one line `footer.gap` px clear of
// it, and on a narrow phone the credit collapsed to "©" and its info button (a 48 px target).
import {
  contrastRatio,
  mapChrome,
  mapPictures,
  MIN_TEXT_CONTRAST,
  sizes,
  stylePictures,
  uiThemes,
} from '@huntclub/design';
import { footerContrast, footerMatchesStyle, wordMatchesStyle } from '@huntclub/design/testing';
import {
  CREDIT_FIT,
  CREDIT_WORDS,
  DEFAULT_LAYER_CHOICES,
  MAP_STYLES,
  mapCredits,
  mapStyleIdOf,
  mapTheme,
  chooseMapStyle,
  SCALE_BAR_MIN_SHARE,
} from '@huntclub/shared';
import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { inTheme } from '../../test-utils/themeAudit';
import { openStandFixture } from '../../test-utils/mapFixtures';
import { MapFooter } from '../components/MapFooter';
import { OpenStandMarker } from '../components/OpenStandMarker';
import { SCALE_BACKING, ScaleBar } from '../components/ScaleBar';
import { mapScaleBar, SCALE_BAR_MAX_WIDTH } from '../geo';
import { MapGround, MapStyleThemeProvider } from '../mapStyleTheme';

const AT = { lat: 40.79, zoom: 15.5 };
const scale = () => StyleSheet.flatten(screen.getByLabelText(/^Scale: bar is/).props.style);

describe('the scale bar', () => {
  it('sits on the picture backing, padded 4 px on a small radius, where it was drawn', async () => {
    // Off a map (no style given): the app theme's picture.
    await render(<ScaleBar {...AT} />);
    const style = scale();
    expect(SCALE_BACKING).toBe(mapChrome.scale.backing);
    // A token: the map picture's halo at MAP_BACKING_ALPHA, never a raw colour.
    expect(style.backgroundColor).toBe(mapPictures.dark.backing);
    expect(style.padding).toBe(SCALE_BACKING.pad);
    expect(style.borderRadius).toBe(SCALE_BACKING.radius);
    // The backing grows round the bar, so the bar and its length stay on the footer line.
    expect(style.marginLeft).toBe(-SCALE_BACKING.pad);
    expect(style.marginBottom).toBe(-SCALE_BACKING.pad);
  });
});

describe('the footer line', () => {
  const credits = mapCredits(DEFAULT_LAYER_CHOICES);
  /** The room a 375 px phone's footer has: the map less its insets. */
  const phone375 = 375 - 2 * mapChrome.inset;

  it('keeps the credit 8 px clear of the scale backing', async () => {
    await render(<MapFooter {...AT} credits={credits} width={1280} />);
    expect(mapChrome.footer.gap).toBeGreaterThanOrEqual(8);
    const line = screen.getByTestId('map-credit').parent!.parent!.parent!;
    expect(StyleSheet.flatten(line.props.style).columnGap).toBe(mapChrome.footer.gap);
    // Wide: the whole credit, on one line, with no info button.
    expect(screen.getAllByTestId('map-credit')).toHaveLength(1);
    expect(screen.queryByTestId('map-credit-info')).toBeNull();
  });

  it('collapses the credit to "©" and its info button at 375 px, never a second line', async () => {
    await render(<MapFooter {...AT} credits={credits} width={phone375} />);
    expect(screen.queryAllByTestId('map-credit')).toHaveLength(0);
    expect(screen.getByText(CREDIT_WORDS.mark)).toBeTruthy();
    const info = screen.getByTestId('map-credit-info');
    // The icon's 48 px target.
    const slop = info.props.hitSlop as { left: number; right: number };
    expect(CREDIT_FIT.icon + slop.left + slop.right).toBeGreaterThanOrEqual(sizes.minTapTarget);
  });
});

/** Each map style, by its label. */
const STYLE_ROWS = MAP_STYLES.map((entry) => [entry.label, entry] as const);
const APP_THEMES = ['dark', 'light'] as const;

// UI Director's review of #367 (2026-12-11): the web drew Night Scout's and Red light's scale on
// the daylight theme's light plate; the app drew Red light's in the field picture's white. Every
// style, in both app themes: the footer takes the map style's picture (`stylePictures`).
describe.each(APP_THEMES)('the footer in the %s app theme', (appTheme) => {
  const credits = mapCredits(DEFAULT_LAYER_CHOICES);

  it.each(STYLE_ROWS)(
    "draws on %s in that style's picture, its words 4.5:1 over every ground",
    async (_label, entry) => {
      const choices = chooseMapStyle(DEFAULT_LAYER_CHOICES, entry.id);
      const drawnIn = { theme: mapTheme(choices.styleTheme, appTheme), basemap: choices.basemap };
      await render(
        await inTheme(
          <MapStyleThemeProvider value={drawnIn}>
            <MapFooter {...AT} credits={credits} width={1280} />
          </MapStyleThemeProvider>,
          appTheme,
        ),
      );
      const style = mapStyleIdOf(choices, appTheme);
      const picture = stylePictures[style];
      const backing = StyleSheet.flatten(
        (await screen.findByLabelText(/^Scale: bar is/)).props.style,
      );
      const words = [
        screen.getByText(mapScaleBar(AT.lat, AT.zoom).label),
        screen.getByTestId('map-credit'),
      ];
      const drawn = {
        backing: backing.backgroundColor as string,
        text: StyleSheet.flatten(words[0]!.props.style).color as string,
        halo: StyleSheet.flatten(words[0]!.props.style).textShadowColor as string,
      };
      expect(drawn).toEqual({ backing: picture.backing, text: picture.text, halo: picture.halo });
      for (const word of words) {
        const flat = StyleSheet.flatten(word.props.style);
        expect([flat.color, flat.textShadowColor]).toEqual([picture.text, picture.halo]);
      }
      expect(footerMatchesStyle(drawn, style)).toBe(true);
      expect(footerContrast(drawn, style)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
    },
  );
});

describe.each(APP_THEMES)('the footer in the %s app theme', (appTheme) => {
  // UI Director, 2026-12-11: stand names in Red light by day kept the page's white halo. Every word
  // on the map (stand, zone, property and shape names, hunters' and help labels: `MapLabel`) is
  // the style's ink on its halo; the stand's plate on the ground is the style's theme.
  it.each(STYLE_ROWS)(
    "writes a stand's name on %s in that style's picture, its plate in the style's theme",
    async (_label, entry) => {
      const choices = chooseMapStyle(DEFAULT_LAYER_CHOICES, entry.id);
      const theme = mapTheme(choices.styleTheme, appTheme);
      await render(
        await inTheme(
          <MapStyleThemeProvider value={{ theme, basemap: choices.basemap }}>
            <MapGround>
              <OpenStandMarker stand={openStandFixture} />
            </MapGround>
          </MapStyleThemeProvider>,
          appTheme,
        ),
      );
      const style = mapStyleIdOf(choices, appTheme);
      const picture = stylePictures[style];
      const colourOf = (node: ReturnType<typeof screen.getByText>) =>
        StyleSheet.flatten(node.props.style).color as string;
      const name = await screen.findByText(openStandFixture.name);
      const copies = screen
        .getAllByText(openStandFixture.name, { includeHiddenElements: true })
        .filter((node) => node !== name);
      const drawn = { text: colourOf(name), halo: colourOf(copies[0]!) };
      expect(drawn).toEqual({ text: picture.text, halo: picture.halo });
      expect(new Set(copies.map(colourOf))).toEqual(new Set([picture.halo]));
      expect(wordMatchesStyle(drawn, style)).toBe(true);
      expect(contrastRatio(drawn.text, drawn.halo)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
      const plate = StyleSheet.flatten(screen.getByTestId('stand-square').props.style);
      expect(plate.backgroundColor).toBe(uiThemes[theme].colors.card);
    },
  );
});

describe("the scale bar at the map's furthest zoom (UI Director, 2026-12-11)", () => {
  it(`never shrinks to a stub: at zoom 0 the bar is at least ${SCALE_BAR_MIN_SHARE * 100}% of its 140 pt`, () => {
    expect(SCALE_BAR_MAX_WIDTH).toBe(140);
    // The app sets no minimum zoom: MapLibre's own, 0, the whole world. The equator to the far north.
    for (const lat of [0, 30, 45, 60, 70]) {
      const bar = mapScaleBar(lat, 0);
      expect(bar.length).toBeLessThanOrEqual(SCALE_BAR_MAX_WIDTH);
      expect(bar.length).toBeGreaterThanOrEqual(SCALE_BAR_MIN_SHARE * SCALE_BAR_MAX_WIDTH);
    }
  });
});
