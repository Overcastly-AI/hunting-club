import { mapChrome, UI_BORDER_WIDTH } from '@huntclub/design';
import { LEGEND_WORDS, type LegendLayer, type OverlayId } from '@huntclub/shared';
import { X } from 'lucide-react-native';
import { Pressable, ScrollView, View } from 'react-native';

import { colors, makeUiStyles, mapTextHalo, sizes, spacing, uiText, useUiTheme } from '../../theme';
import { ControlIcon } from '../../ui/icon';
import { HaloText } from './HaloText';

const LEGEND = mapChrome.legend;

/**
 * The legend chips of the layers on (docs/DESIGN.md "Map chrome"; shared `mapLegends`): bottom
 * left over the footer line, no box. Each is the layer's name and its note ("Not a right to
 * hunt") beside its X (a HUD circle in a 48 px target), then its stops: a swatch edged in the map
 * text's colour, and the words, 13 px on the map halo, so colour is never the only cue. Past
 * `legend.listHeight` the stops scroll. The web's chip is the same.
 */
export function MapLegend({
  legends,
  onHide,
}: {
  legends: readonly LegendLayer[];
  onHide: (id: OverlayId) => void;
}) {
  const styles = useStyles();
  const ui = useUiTheme();
  return (
    <View testID="map-legend" style={styles.legends}>
      {legends.map((layer) => (
        <View
          key={layer.id}
          testID={`map-legend-${layer.id}`}
          accessibilityRole="summary"
          accessibilityLabel={`${layer.label} legend`}
          style={styles.legend}
        >
          <View style={styles.head}>
            <View style={styles.title}>
              <HaloText accessibilityRole="header">{layer.label}</HaloText>
              {layer.legend.note ? (
                <HaloText style={styles.stop}>{layer.legend.note}</HaloText>
              ) : null}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={LEGEND_WORDS.hide(layer.label)}
              onPress={() => onHide(layer.id)}
              style={styles.dismiss}
            >
              {({ pressed }) => (
                <View style={[styles.dismissFace, pressed && styles.pressed]}>
                  <ControlIcon icon={X} size={ui.control.badgeIcon} color={ui.colors.foreground} />
                </View>
              )}
            </Pressable>
          </View>
          <ScrollView style={styles.list} contentContainerStyle={styles.stops}>
            {layer.legend.stops.map((stop) => (
              <View key={stop.label} testID="legend-stop" style={styles.row}>
                {/* The service's own colour: data, not a theme colour. */}
                <View
                  testID="legend-swatch"
                  style={[styles.swatch, { backgroundColor: stop.color }]}
                />
                <HaloText style={styles.stop}>{stop.label}</HaloText>
              </View>
            ))}
          </ScrollView>
        </View>
      ))}
    </View>
  );
}

const useStyles = makeUiStyles((ui) => ({
  legends: { width: LEGEND.width, maxWidth: '100%', gap: spacing.sm },
  legend: { gap: spacing.xs },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  title: { flex: 1 },
  dismiss: {
    width: sizes.minTapTarget,
    height: sizes.minTapTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dismissFace: {
    width: LEGEND.dismiss,
    height: LEGEND.dismiss,
    borderRadius: ui.radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors['hud-border'],
    backgroundColor: ui.colors.hud,
  },
  pressed: { backgroundColor: ui.colors.accent },
  list: { maxHeight: LEGEND.listHeight, flexGrow: 0 },
  stops: { gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  swatch: {
    width: LEGEND.swatch,
    height: LEGEND.swatch,
    borderWidth: sizes.hairline,
    borderColor: colors.text,
    shadowColor: mapTextHalo.textShadowColor,
    shadowOpacity: 1,
    shadowRadius: sizes.mapHaloWidth,
    shadowOffset: { width: 0, height: 0 },
  },
  stop: { ...uiText('mapDetail'), flexShrink: 1 },
}));
