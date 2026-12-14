import { mapCredits, type LayerChoices } from '@huntclub/shared';
import { mapChrome } from '@huntclub/design';
import { useState, type ComponentProps } from 'react';
import { Animated, type LayoutChangeEvent } from 'react-native';

import { makeUiStyles, spacing } from '../../theme';
import type { ChromeFade } from '../chrome/chromeFade';
import type { CameraView } from '../geo';
import type { MapScreenLayout } from '../useMapScreenLayout';
import { MapFooter } from './MapFooter';
import { MapLegend } from './MapLegend';
import { NotSavedHint } from './NotSavedHint';

/** The footer line sits this far above the sheet's peek. */
const FOOTER_ABOVE_PEEK = spacing.xs;

type Props = {
  fade: ChromeFade;
  layout: MapScreenLayout;
  view: CameraView;
  choices: LayerChoices;
  legend: ComponentProps<typeof MapLegend>;
  /**
   * The area on screen is not saved for no-signal use: its line, when no legend takes the slot
   * (the "From chat" plate takes it too), so the chrome stays within its 25% (docs/DESIGN.md
   * "Map chrome").
   */
  notSaved: boolean;
  onDownload: () => void;
};

/** The Map tab's footer line (scale bar and credit) and the one slot over it. */
export function MapFooterSlot(props: Props) {
  const styles = useStyles();
  const { fade, layout } = props;
  // Above the sheet's peek, or beside a side sheet on the map's bottom; as wide as its line may
  // run (footerWidth).
  const left = layout.insets.left + mapChrome.inset + layout.footerAt.shift;
  const { lift } = layout.footerAt;
  const width = layout.footerWidth;
  // The footer line's height as drawn (its credit wraps on a narrow map): the legend sits over it.
  const [footerHeight, setFooterHeight] = useState<number>(mapChrome.footer.height);
  // The one slot over the footer line (the legend chip, else the "Not saved" line): over it,
  // never on the scale bar or the credit, beside a side sheet with it.
  const overFooter = {
    left: left,
    maxWidth: width,
    bottom: lift + FOOTER_ABOVE_PEEK + footerHeight + mapChrome.legend.gap,
  };
  return (
    <>
      <Animated.View
        testID="map-chrome-footer"
        {...fade}
        onLayout={(event: LayoutChangeEvent) => setFooterHeight(event.nativeEvent.layout.height)}
        style={[
          styles.footer,
          {
            left: left,
            // As wide as its line (it covers only that), wrapping before the map's right edge.
            maxWidth: width,
            bottom: lift + FOOTER_ABOVE_PEEK,
          },
          fade.style,
        ]}
      >
        <MapFooter
          lat={props.view.center.lat}
          zoom={props.view.zoom}
          credits={mapCredits(props.choices)}
          width={width}
        />
      </Animated.View>

      <OverFooterSlot {...props} at={overFooter} />
    </>
  );
}

/**
 * The one slot over the footer line: the legend chip, else the "Not saved" line; over it, never
 * on the scale bar or the credit.
 */
function OverFooterSlot({
  fade,
  legend,
  notSaved,
  onDownload,
  at,
}: Pick<Props, 'fade' | 'legend' | 'notSaved' | 'onDownload'> & {
  at: { left: number; maxWidth: number; bottom: number };
}) {
  const styles = useStyles();
  return (
    <>
      {legend.legends.length ? (
        <Animated.View testID="map-chrome-legend" {...fade} style={[styles.legend, at, fade.style]}>
          <MapLegend {...legend} />
        </Animated.View>
      ) : null}

      {notSaved && !legend.legends.length ? (
        <Animated.View
          testID="map-chrome-offline"
          {...fade}
          style={[styles.legend, at, fade.style]}
        >
          <NotSavedHint onDownload={onDownload} />
        </Animated.View>
      ) : null}
    </>
  );
}

const useStyles = makeUiStyles(() => ({
  footer: { position: 'absolute', alignItems: 'flex-start' },
  legend: { position: 'absolute' },
}));
