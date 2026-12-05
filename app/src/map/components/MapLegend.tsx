import { mapChrome, UI_BORDER_WIDTH } from '@huntclub/design';
import {
  LEGEND_WORDS,
  legendToggleHint,
  type LegendChip,
  type LegendStop,
  type OverlayId,
} from '@huntclub/shared';
import { ChevronDown, ChevronUp, X } from 'lucide-react-native';
import { Pressable, ScrollView, View } from 'react-native';

import { colors, makeUiStyles, mapTextHalo, sizes, spacing, uiText, useUiTheme } from '../../theme';
import { hitSlop } from '../../ui/hit';
import { ControlIcon } from '../../ui/icon';
import { HaloText } from './HaloText';

const LEGEND = mapChrome.legend;

/**
 * The legend chips of the layers on (docs/DESIGN.md "Map chrome"; shared `mapLegends`): bottom
 * left over the footer line, no box, 13 px on the map halo. Folded, as it first shows, a chip is
 * one line `legend.line` px tall (its hit area 48, by hitSlop): its colours as a strip, the layer's name and its note ("Not a right to hunt"),
 * so it stays inside the map's chrome budget; a tap opens it. Open, it is the name and note (a tap
 * folds it) beside its X (a HUD circle in a 48 px target), then its stops: a swatch edged in the
 * map text's colour, and the words, so colour is never the only cue. Past `legend.listHeight` the
 * stops scroll. The web's chip is the same.
 */
export function MapLegend({
  legends,
  onToggle,
  onHide,
}: {
  legends: readonly LegendChip[];
  onToggle: (id: OverlayId) => void;
  onHide: (id: OverlayId) => void;
}) {
  const styles = useStyles();
  const ui = useUiTheme();
  return (
    <View testID="map-legend" style={styles.legends}>
      {legends.map((layer) => {
        const Chevron = layer.open ? ChevronDown : ChevronUp;
        const line = (
          <Pressable
            testID="legend-toggle"
            accessibilityRole="button"
            accessibilityLabel={[layer.label, layer.legend.note].filter(Boolean).join(', ')}
            accessibilityState={{ expanded: layer.open }}
            accessibilityHint={legendToggleHint(layer)}
            onPress={() => onToggle(layer.id)}
            hitSlop={hitSlop(LEGEND.line)}
            style={[styles.toggle, layer.open && styles.toggleOpen]}
          >
            {layer.open ? null : <Swatches stops={layer.legend.stops} size={LEGEND.strip} />}
            <View style={layer.open ? styles.title : styles.line}>
              <HaloText accessibilityRole="header" style={styles.name}>
                {layer.label}
              </HaloText>
              {layer.legend.note ? (
                <HaloText style={styles.stop}>{layer.legend.note}</HaloText>
              ) : null}
            </View>
            <ControlIcon icon={Chevron} size={ui.control.badgeIcon} color={colors.text} />
          </Pressable>
        );
        return (
          <View
            key={layer.id}
            testID={`map-legend-${layer.id}`}
            accessibilityRole="summary"
            accessibilityLabel={`${layer.label} legend`}
            style={layer.open ? styles.open : styles.folded}
          >
            {layer.open ? (
              <>
                <View style={styles.head}>
                  {line}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={LEGEND_WORDS.hide(layer.label)}
                    onPress={() => onHide(layer.id)}
                    style={styles.dismiss}
                  >
                    {({ pressed }) => (
                      <View style={[styles.dismissFace, pressed && styles.pressed]}>
                        <ControlIcon
                          icon={X}
                          size={ui.control.badgeIcon}
                          color={ui.colors.foreground}
                        />
                      </View>
                    )}
                  </Pressable>
                </View>
                <ScrollView style={styles.list} contentContainerStyle={styles.stops}>
                  {layer.legend.stops.map((stop) => (
                    <View key={stop.label} testID="legend-stop" style={styles.row}>
                      <Swatches stops={[stop]} size={LEGEND.swatch} />
                      <HaloText style={styles.stop}>{stop.label}</HaloText>
                    </View>
                  ))}
                </ScrollView>
              </>
            ) : (
              line
            )}
          </View>
        );
      })}
    </View>
  );
}

/**
 * Stops' colours as `size` px squares in a row, edged in the map text's colour on the halo: one
 * beside its words when open, the whole strip on the folded line. The colours are the layer's
 * tokens (map data, not theme colours).
 */
function Swatches({ stops, size }: { stops: readonly LegendStop[]; size: number }) {
  const styles = useStyles();
  return (
    <View testID="legend-swatches" style={styles.swatches}>
      {stops.map((stop) => (
        <View
          key={stop.label}
          testID="legend-swatch"
          style={{ width: size, height: size, backgroundColor: stop.color }}
        />
      ))}
    </View>
  );
}

const useStyles = makeUiStyles((ui) => ({
  legends: { maxWidth: '100%', gap: spacing.sm, alignItems: 'flex-start' },
  folded: { maxWidth: '100%' },
  open: { width: LEGEND.width, maxWidth: '100%', gap: spacing.xs },
  toggle: {
    minHeight: LEGEND.line,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    maxWidth: '100%',
  },
  toggleOpen: { flex: 1 },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexShrink: 1,
    flexWrap: 'wrap',
  },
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
  swatches: {
    flexDirection: 'row',
    borderWidth: sizes.hairline,
    borderColor: colors.text,
    shadowColor: mapTextHalo.textShadowColor,
    shadowOpacity: 1,
    shadowRadius: sizes.mapHaloWidth,
    shadowOffset: { width: 0, height: 0 },
  },
  name: { flexShrink: 1 },
  stop: { ...uiText('mapDetail'), flexShrink: 1 },
}));
