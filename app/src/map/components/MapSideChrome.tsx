import { mapChrome } from '@huntclub/design';
import type { ComponentProps } from 'react';
import { Animated, View } from 'react-native';

import { makeUiStyles, spacing } from '../../theme';
import type { ChromeFade } from '../chrome/chromeFade';
import type { MapScreenLayout } from '../useMapScreenLayout';
import { COMPASS_INSET, MapCompass } from './MapCompass';
import { controlCells, groupHeight, MapControls } from './MapControls';

/** The compass sits this far under the icon group. */
const COMPASS_GAP = spacing.sm;

type Props = {
  fade: ChromeFade;
  layout: MapScreenLayout;
  controls: ComponentProps<typeof MapControls>;
  compass: ComponentProps<typeof MapCompass>;
};

/** The Map tab's right edge: the icon group (Layers, Find me, Fit property), the compass under it. */
export function MapSideChrome({ fade, layout, controls, compass }: Props) {
  const styles = useStyles();
  const { mapTop: top, insets } = layout;
  const { right } = insets;
  // A full sheet covers the map: the compass hides with the rest.
  const sheetFull = layout.sheet.covers;
  // Fit property in the group puts the compass under one more cell.
  const fitOffered = Boolean(controls.onFitProperty);
  return (
    <>
      <Animated.View
        testID="map-chrome-stack"
        {...fade}
        style={[
          styles.stack,
          { top: top + mapChrome.inset, right: right + mapChrome.inset },
          fade.style,
        ]}
      >
        <MapControls {...controls} />
      </Animated.View>

      {/* The compass stays while the map moves (it is what shows the turn); only a full sheet hides it. */}
      <View
        testID="map-chrome-compass"
        pointerEvents={sheetFull ? 'none' : 'box-none'}
        accessibilityElementsHidden={sheetFull}
        importantForAccessibility={sheetFull ? 'no-hide-descendants' : 'auto'}
        style={[
          styles.compass,
          {
            top:
              top +
              mapChrome.inset +
              groupHeight(controlCells({ fitProperty: fitOffered, search: false })) +
              COMPASS_GAP,
            right: right + mapChrome.inset + COMPASS_INSET,
            opacity: sheetFull ? 0 : 1,
          },
        ]}
      >
        <MapCompass {...compass} />
      </View>
    </>
  );
}

const useStyles = makeUiStyles(() => ({
  stack: { position: 'absolute' },
  compass: { position: 'absolute' },
}));
