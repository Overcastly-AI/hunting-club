import type { MapPicture } from '@huntclub/design';
import { Text, type TextProps } from 'react-native';

import { makeUiStyles, mapPictureOf, mapTextHalo, uiText, useTextScale } from '../../theme';

/**
 * Text drawn on the map: at least 13 px in the map's ink on its halo (in red light, both reds).
 * Follows the text size up to 200%, then stops so markers stay on the map. `picture`: another
 * picture's ink and halo than the app theme's (the footer line's, its map style's).
 */
export function HaloText({ style, picture, ...props }: TextProps & { picture?: MapPicture }) {
  const styles = useStyles();
  const { maxMultiplier } = useTextScale();
  return (
    <Text
      maxFontSizeMultiplier={maxMultiplier}
      {...props}
      style={[
        styles.text,
        picture ? { color: picture.text } : null,
        style,
        picture ? mapTextHalo(picture) : styles.halo,
      ]}
    />
  );
}

const useStyles = makeUiStyles((ui) => ({
  text: { ...uiText('mapLabel'), color: mapPictureOf(ui).text },
  halo: mapTextHalo(mapPictureOf(ui)),
}));
