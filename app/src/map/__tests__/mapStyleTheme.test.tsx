// The club's marks and words on a map follow the map's style, not only the app's theme (UI review
// 2026-12-08: Night Scout's club overlay was still styled for light maps).
import { basemapPalettes, mapPictures, stylePictures } from '@huntclub/design';
import { render, screen } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';

import { inTheme } from '../../test-utils/themeAudit';
import { MapLabel } from '../components/MapLabel';
import { MapStyleThemeProvider, useStylePicture } from '../mapStyleTheme';

function ZoneColour() {
  const { zone } = useStylePicture();
  return <Text testID="zone">{`${zone.color} ${zone.halo}`}</Text>;
}

const NIGHT_SCOUT = { theme: 'dark', basemap: 'topo' } as const;

describe('on Night Scout in a daylight app', () => {
  it("draws the zones in Night Scout's own violet on its dark band", async () => {
    await render(
      await inTheme(
        <MapStyleThemeProvider value={NIGHT_SCOUT}>
          <ZoneColour />
        </MapStyleThemeProvider>,
        'light',
      ),
    );
    const { color, halo } = basemapPalettes.nightScout.zone!;
    expect((await screen.findByTestId('zone')).props.children).toBe(`${color} ${halo}`);
  });

  it("writes map words in Night Scout's picture: its ink on its halo", async () => {
    await render(
      await inTheme(
        <MapStyleThemeProvider value={NIGHT_SCOUT}>
          <MapLabel text="North 40" />
        </MapStyleThemeProvider>,
        'light',
      ),
    );
    const words = (await screen.findAllByText('North 40', { includeHiddenElements: true })).map(
      (t) => StyleSheet.flatten(t.props.style).color as string,
    );
    const { text, halo } = stylePictures.nightScout;
    expect(words.at(-1)).toBe(text);
    expect(new Set(words.slice(0, -1))).toEqual(new Set([halo]));
  });

  it("keeps the theme's own picture on the aerial", async () => {
    await render(
      await inTheme(
        <MapStyleThemeProvider value={{ theme: 'light', basemap: 'hybrid' }}>
          <ZoneColour />
        </MapStyleThemeProvider>,
        'light',
      ),
    );
    const { color, halo } = mapPictures.light.zone;
    expect((await screen.findByTestId('zone')).props.children).toBe(`${color} ${halo}`);
  });
});
