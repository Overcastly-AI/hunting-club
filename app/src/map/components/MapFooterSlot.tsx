import { mapCredits, type LayerChoices } from '@huntclub/shared';
import type { ComponentProps } from 'react';
import { Animated, type LayoutChangeEvent } from 'react-native';

import { makeUiStyles, spacing } from '../../theme';
import type { ChromeFade } from '../chrome/chromeFade';
import type { CameraView } from '../geo';
import { MapFooter } from './MapFooter';
import { MapLegend } from './MapLegend';
import { NotSavedHint } from './NotSavedHint';

/** The footer line sits this far above the sheet's peek. */
export const FOOTER_ABOVE_PEEK = spacing.xs;

type Props = {
  fade: ChromeFade;
  /** The footer line's left edge and how far above the map's bottom it sits. */
  left: number;
  lift: number;
  /** How wide the footer line, and the slot over it, may run (beside a side sheet, the rest). */
  width: number;
  /** The one slot over the footer line, where the legend or the "Not saved" line goes. */
  overFooter: { left: number; maxWidth: number; bottom: number };
  onFooterHeight: (height: number) => void;
  view: CameraView;
  choices: LayerChoices;
  legend: ComponentProps<typeof MapLegend>;
  /** The area on screen is not saved for no-signal use: its line, when no legend takes the slot. */
  notSaved: boolean;
  onDownload: () => void;
};

/** The Map tab's footer line (scale bar and credit) and the one slot over it. */
export function MapFooterSlot(props: Props) {
  const styles = useStyles();
  const { fade, overFooter, legend } = props;
  return (
    <>
      <Animated.View
        testID="map-chrome-footer"
        {...fade}
        onLayout={(event: LayoutChangeEvent) =>
          props.onFooterHeight(event.nativeEvent.layout.height)
        }
        style={[
          styles.footer,
          {
            left: props.left,
            // As wide as its line (it covers only that), wrapping before the map's right edge.
            maxWidth: props.width,
            bottom: props.lift + FOOTER_ABOVE_PEEK,
          },
          fade.style,
        ]}
      >
        <MapFooter
          lat={props.view.center.lat}
          zoom={props.view.zoom}
          credits={mapCredits(props.choices)}
          width={props.width}
        />
      </Animated.View>

      {legend.legends.length ? (
        <Animated.View
          testID="map-chrome-legend"
          {...fade}
          style={[styles.legend, overFooter, fade.style]}
        >
          <MapLegend {...legend} />
        </Animated.View>
      ) : null}

      {props.notSaved && !legend.legends.length ? (
        <Animated.View
          testID="map-chrome-offline"
          {...fade}
          style={[styles.legend, overFooter, fade.style]}
        >
          <NotSavedHint onDownload={props.onDownload} />
        </Animated.View>
      ) : null}
    </>
  );
}

const useStyles = makeUiStyles(() => ({
  footer: { position: 'absolute', alignItems: 'flex-start' },
  legend: { position: 'absolute' },
}));
