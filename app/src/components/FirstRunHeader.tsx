import {
  logoBareSize,
  logoContoursSvg,
  logoMarkSvg,
  logoVariantFor,
  UI_BORDER_WIDTH,
} from '@huntclub/design';
import { APP_NAME } from '@huntclub/shared/app';
import { Text, useWindowDimensions, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { makeUiStyles, spacing, uiText, useUiTheme } from '../theme';

/** The bare mark's height in the first-run lockup (Design, 2026-12-17). */
export const FIRST_RUN_MARK = 44;

/**
 * The contour backdrop: its band along the top edge, the drawing's width over the screen's, and
 * where the ridge's centre sits (shares of the screen's width and the band's height), so its
 * steep upper side runs off the top right.
 */
const BAND_HEIGHT = 168;
const BAND_OVERSCAN = 1.5;
const RIDGE_CENTRE = { x: 0.6, y: 0.2 } as const;

/**
 * The bare topo mark (packages/design logoMarkSvg, the header mark), `height` tall: its lines
 * in the page's text colour, you in the theme's `--primary` (hunter orange; red light's own). Decoration: the app's name beside it says it.
 */
function LogoMark({ height = FIRST_RUN_MARK }: { height?: number }) {
  const ui = useUiTheme();
  const variant = logoVariantFor(height);
  const [w, h] = logoBareSize(variant);
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <SvgXml
        // You in the theme's own orange (red light's own accent at night).
        xml={logoMarkSvg({ variant, bare: true, you: ui.colors.primary })}
        width={(height * w) / h}
        height={height}
        color={ui.colors.foreground}
      />
    </View>
  );
}

/**
 * The mark's own contours, drawn large along the top edge in the hairline colour: a quiet
 * backdrop, never a texture over the form (it stays in its band), and nothing orange.
 */
function ContourBand() {
  const styles = useStyles();
  const ui = useUiTheme();
  const { width } = useWindowDimensions();
  const [w, h] = logoBareSize();
  const drawn = width * BAND_OVERSCAN;
  const drawnHeight = (drawn * h) / w;
  return (
    <View
      testID="first-run-contours"
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.band}
    >
      <SvgXml
        // A hairline however large it is drawn: the stroke in viewBox units.
        xml={logoContoursSvg({ stroke: (UI_BORDER_WIDTH * w) / drawn })}
        width={drawn}
        height={drawnHeight}
        color={ui.colors.border}
        style={[
          styles.contours,
          {
            left: RIDGE_CENTRE.x * width - drawn / 2,
            top: RIDGE_CENTRE.y * BAND_HEIGHT - drawnHeight / 2,
          },
        ]}
      />
    </View>
  );
}

/**
 * The first-run screens' header (sign-in and the welcome, Design 2026-12-17): the bare mark over
 * the app's name, centred, over the mark's contours along the top edge. The name is set in the
 * brand style (20 px) at the app's heaviest Archivo cut: the app loads 400, 500 and 600 only.
 */
export function FirstRunHeader() {
  const styles = useStyles();
  return (
    <View style={styles.header}>
      <ContourBand />
      <LogoMark />
      <Text style={styles.wordmark}>{APP_NAME}</Text>
    </View>
  );
}

const useStyles = makeUiStyles((ui) => ({
  header: {
    alignItems: 'center',
    gap: spacing[2],
    paddingTop: spacing[10],
    paddingBottom: spacing[4],
  },
  // Out to the screen's edges (Screen pads 16), clipped to its band.
  band: {
    position: 'absolute',
    top: -spacing[4],
    left: -spacing[4],
    right: -spacing[4],
    height: BAND_HEIGHT,
    overflow: 'hidden',
  },
  contours: { position: 'absolute' },
  wordmark: { ...uiText('brand'), color: ui.colors.foreground },
}));
