import { mapChrome, PILL_BOTTOM } from '@huntclub/design';
import { useState, type ComponentProps } from 'react';
import { Animated, View, type LayoutChangeEvent } from 'react-native';

import { router } from 'expo-router';

import { shapeOverlay, type useShapeOverlay } from '../../chat/shapeOverlay';
import { PAIR_RADIO_ROUTE } from '../../radio/routes';
import { HeardHelpBanner } from '../../safety/components/HeardHelpBanner';
import { makeUiStyles, spacing } from '../../theme';
import type { ChromeFade } from '../chrome/chromeFade';
import type { MapScreenLayout } from '../useMapScreenLayout';
import { MapPill } from './MapPill';
import { ShapeOverlayBanner } from './ShapeOverlayBanner';

type Props = {
  fade: ChromeFade;
  layout: MapScreenLayout;
  pill: Omit<ComponentProps<typeof MapPill>, 'open' | 'onToggle' | 'onParty' | 'onPairRadio'>;
  /** The pill's card: a tap on the pill opens it, and either of its links closes it. */
  cardOpen: boolean;
  setCardOpen: (open: boolean | ((open: boolean) => boolean)) => void;
  onHeardHelp: () => void;
  overlay: ReturnType<typeof useShapeOverlay>;
};

/**
 * The Map tab's top-left column: the one pill (its card under it), then others asking for a
 * hand, then a chat's shapes line ("From chat") under those.
 */
export function MapTopPlates(props: Props) {
  const { layout, onHeardHelp, overlay } = props;
  const styles = useStyles();
  // Under the status bar, beside a side sheet that reaches them; the room to the icon stack's
  // left: the pill, its card and the plates never run under it.
  const { mapTop: top, pillRoom } = layout;
  const left = layout.insets.left + mapChrome.inset + layout.sheet.pillShift;
  // Others asking for a hand, under the pill: the chat's shapes line goes under it.
  const [heardHelpHeight, setHeardHelpHeight] = useState(0);
  return (
    <>
      <PillPlate {...props} top={top} left={left} room={pillRoom} />

      <View
        onLayout={(event: LayoutChangeEvent) => setHeardHelpHeight(event.nativeEvent.layout.height)}
        pointerEvents="box-none"
        style={[
          styles.heardHelp,
          {
            top: top + PILL_BOTTOM + spacing.sm,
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

/** The one pill, its card under it: a tap toggles the card, and either of its links closes it. */
function PillPlate({
  fade,
  pill,
  cardOpen,
  setCardOpen,
  top,
  left,
  room,
}: Pick<Props, 'fade' | 'pill' | 'cardOpen' | 'setCardOpen'> & {
  top: number;
  left: number;
  /** The room to the icon stack's left. */
  room: number;
}) {
  const styles = useStyles();
  return (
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
          ...(cardOpen ? { width: room } : { maxWidth: room }),
        },
        fade.style,
      ]}
    >
      <MapPill
        {...pill}
        open={cardOpen}
        onToggle={() => setCardOpen((open) => !open)}
        onParty={() => {
          setCardOpen(false);
          router.navigate('/party');
        }}
        onPairRadio={() => {
          setCardOpen(false);
          router.push(PAIR_RADIO_ROUTE);
        }}
      />
    </Animated.View>
  );
}

const useStyles = makeUiStyles(() => ({
  pill: { position: 'absolute' },
  heardHelp: { position: 'absolute' },
  // In its column under the pill, not placed on its own.
  heardHelpPlate: { position: 'relative', alignSelf: 'flex-start' },
}));
