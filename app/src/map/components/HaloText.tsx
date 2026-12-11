import { Text, type TextProps } from 'react-native';

import { makeUiStyles, mapTextHalo, uiText, useTextScale } from '../../theme';
import { useStylePicture } from '../mapStyleTheme';

/**
 * Text drawn on the map: at least 13 px in the map style's ink on its halo (`useStylePicture`:
 * Red light's reds, light on dark on the aerial and Night Scout, dark on light on Topo's paper),
 * never the app theme's. Follows the text size up to 200%, then stops so markers stay on the map.
 */
export function HaloText({ style, ...props }: TextProps) {
  const styles = useStyles();
  const picture = useStylePicture();
  const { maxMultiplier } = useTextScale();
  return (
    <Text
      maxFontSizeMultiplier={maxMultiplier}
      {...props}
      style={[styles.text, { color: picture.text }, style, mapTextHalo(picture)]}
    />
  );
}

const useStyles = makeUiStyles(() => ({
  text: uiText('mapLabel'),
}));
