import { mapChrome } from '@huntclub/design';
import { useState, type ComponentProps } from 'react';
import { Animated, View, type LayoutChangeEvent } from 'react-native';

import { shapeOverlay, type useShapeOverlay } from '../../chat/shapeOverlay';
import { HeardHelpBanner } from '../../safety/components/HeardHelpBanner';
import { makeUiStyles, spacing } from '../../theme';
import type { ChromeFade } from '../chrome/chromeFade';
import { MapPill } from './MapPill';
import { ShapeOverlayBanner } from './ShapeOverlayBanner';

type Props = {
  fade: ChromeFade;
  /** Where the plates start: under the status bar, beside a side sheet that reaches them. */
  top: number;
  left: number;
  /** The room to the icon stack's left: the pill, its card and the plates never run under it. */
  pillRoom: number;
  pill: Omit<ComponentProps<typeof MapPill>, 'open'>;
  cardOpen: boolean;
  onHeardHelp: () => void;
  overlay: ReturnType<typeof useShapeOverlay>;
};

/**
 * The Map tab's top-left column: the one pill (its card under it), then others asking for a
 * hand, then a chat's shapes line ("From chat") under those.
 */
export function MapTopPlates({
  fade,
  top,
  left,
  pillRoom,
  pill,
  cardOpen,
  onHeardHelp,
  overlay,
}: Props) {
  const styles = useStyles();
  // Others asking for a hand, under the pill: the chat's shapes line goes under it.
  const [heardHelpHeight, setHeardHelpHeight] = useState(0);
  return (
    <>
      <Animated.View
        testID="map-chrome-pill"
        {...fade}
        style={[
          styles.pill,
          {
            top: top + mapChrome.inset,
            // Beside a side sheet that reaches it.
            left,
            // As wide as the pill (it covers only itself), and with the card open the room to the
            // stack's left: the pill and its card never run under it.
            ...(cardOpen ? { width: pillRoom } : { maxWidth: pillRoom }),
          },
          fade.style,
        ]}
      >
        <MapPill {...pill} open={cardOpen} />
      </Animated.View>

      <View
        onLayout={(event: LayoutChangeEvent) => setHeardHelpHeight(event.nativeEvent.layout.height)}
        pointerEvents="box-none"
        style={[
          styles.heardHelp,
          {
            top: top + mapChrome.inset + mapChrome.pill.height + spacing.sm,
            left,
            maxWidth: pillRoom,
          },
        ]}
      >
        <HeardHelpBanner onOpen={onHeardHelp} style={styles.heardHelpPlate} />
      </View>

      {overlay ? (
        <ShapeOverlayBanner
          name={overlay.name}
          onHide={shapeOverlay.hide}
          style={{
            top:
              top +
              mapChrome.inset +
              mapChrome.pill.height +
              spacing.sm +
              (heardHelpHeight ? heardHelpHeight + spacing.sm : 0),
            left,
            maxWidth: pillRoom,
          }}
        />
      ) : null}
    </>
  );
}

const useStyles = makeUiStyles(() => ({
  pill: { position: 'absolute' },
  heardHelp: { position: 'absolute' },
  // In its column under the pill, not placed on its own.
  heardHelpPlate: { position: 'relative', alignSelf: 'flex-start' },
}));
