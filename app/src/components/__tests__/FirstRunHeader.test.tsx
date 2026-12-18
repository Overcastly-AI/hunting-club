// The first-run header (Design, 2026-12-17): the bare topo mark 44 tall from packages/design's
// logo, the app's name in the brand style, and the mark's own contours along the top edge in the
// hairline colour, with nothing orange in them. In red light your dot takes the theme's own accent.
import {
  LOGO_COLORS,
  logoBareSize,
  logoVariantFor,
  UI_BRAND_WEIGHT,
  UI_FONT_FACES,
  uiThemes,
} from '@huntclub/design';
import { APP_NAME } from '@huntclub/shared/app';
import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { ThemeOverride, uiText } from '../../theme';
import { FIRST_RUN_MARK, FirstRunHeader } from '../FirstRunHeader';

// The real SvgXml, watched for what each drawing was given.
jest.mock('react-native-svg', () => {
  const svg = jest.requireActual<typeof import('react-native-svg')>('react-native-svg');
  return { ...svg, SvgXml: jest.fn(svg.SvgXml) };
});

type Drawn = Parameters<typeof SvgXml>[0] & { xml: string };

async function drawn(theme: 'dark' | 'light' | 'red') {
  jest.mocked(SvgXml).mockClear();
  await render(
    <ThemeOverride name={theme}>
      <FirstRunHeader />
    </ThemeOverride>,
  );
  const given = jest.mocked(SvgXml).mock.calls.map(([props]) => props as Drawn);
  // The mark has its dots; the contours have none.
  const mark = given.findLast((props) => props.xml.includes('<circle'));
  const contours = given.findLast((props) => !props.xml.includes('<circle'));
  return { mark: mark!, contours: contours! };
}

describe('the first-run header', () => {
  it('draws the bare mark 44 tall, then the app name in the brand style, Archivo ExtraBold', async () => {
    const { mark } = await drawn('dark');
    expect(FIRST_RUN_MARK).toBe(44);
    const [w, h] = logoBareSize(logoVariantFor(FIRST_RUN_MARK));
    expect([mark.height, mark.width]).toEqual([44, (44 * w) / h]);
    expect(mark.color).toBe(uiThemes.dark.colors.foreground);
    expect(mark.xml).toContain(`fill="${uiThemes.dark.colors.primary}"`);
    const name = screen.getByText(APP_NAME);
    expect(StyleSheet.flatten(name.props.style)).toMatchObject(uiText('brand'));
    // The web brand's weight (Design and UI Director, review of #556), from the bundled cut.
    expect(uiText('brand').fontFamily).toBe(UI_FONT_FACES[UI_BRAND_WEIGHT]);
    expect(UI_FONT_FACES[UI_BRAND_WEIGHT]).toBe('Archivo-ExtraBold');
  });

  it('draws the contours in the hairline colour, with no dots and nothing orange', async () => {
    const { contours } = await drawn('light');
    expect(contours.color).toBe(uiThemes.light.colors.border);
    expect(contours.xml).not.toContain(LOGO_COLORS.logoYou);
    expect(screen.getByTestId('first-run-contours', { includeHiddenElements: true })).toBeTruthy();
  });

  it('keeps red light red: your dot in its own accent, never hunter orange', async () => {
    const { mark } = await drawn('red');
    expect(mark.xml).toContain(`fill="${uiThemes.red.colors.primary}"`);
    expect(mark.xml).not.toContain(LOGO_COLORS.logoYou);
  });
});
