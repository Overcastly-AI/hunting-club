import { imageryColor, mapChrome, UI_BORDER_WIDTH, uiColorName } from '@huntclub/design';
import {
  LEGEND_WORDS,
  legendToggleHint,
  type LegendChip,
  type LegendStop,
  type OverlayId,
} from '@huntclub/shared';
import { ChevronDown, ChevronUp, X } from 'lucide-react-native';
import { Pressable, ScrollView, Text, View } from 'react-native';

import {
  makeUiStyles,
  mapMarkHalo,
  sizes,
  spacing,
  uiText,
  useTextScale,
  useUiTheme,
} from '../../theme';
import { hitSlop } from '../../ui/hit';
import { ControlIcon } from '../../ui/icon';
import { useStylePicture } from '../mapStyleTheme';
import { HaloText } from './HaloText';

const LEGEND = mapChrome.legend;
/** The head's ink, by its variable name in `ui.colors`. */
const HEAD_INK = uiColorName(LEGEND.head.ink);

/**
 * The legend chips of the layers on (docs/DESIGN.md "Map chrome"; shared `mapLegends`): bottom
 * left over the footer line. Its head (the folded line; open, the name and note) is on the HUD
 * (`legend.head`), so "Not a right to hunt" reads over every basemap in both themes; its stops are
 * 13 px on the map halo. Folded, as it first shows, a chip is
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
  const { maxMultiplier } = useTextScale();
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
            {layer.open ? null : <Swatches stops={layer.legend.stops} size={LEGEND.strip} onHead />}
            <View style={layer.open ? styles.title : styles.line}>
              <Text
                accessibilityRole="header"
                maxFontSizeMultiplier={maxMultiplier}
                style={[styles.headName, styles.name]}
              >
                {layer.label}
              </Text>
              {layer.legend.note ? (
                <Text maxFontSizeMultiplier={maxMultiplier} style={styles.headNote}>
                  {layer.legend.note}
                </Text>
              ) : null}
            </View>
            <ControlIcon icon={Chevron} size={ui.control.badgeIcon} color={ui.colors[HEAD_INK]} />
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
 * beside its words when open; the whole strip on the folded line, `onHead`, edged in the head's
 * ink. The colours are the layer's tokens (map data, not theme colours), drawn as the map draws
 * them (red light greys and dims them under its veil, `imageryColor`).
 */
function Swatches({
  stops,
  size,
  onHead,
}: {
  stops: readonly LegendStop[];
  size: number;
  onHead?: boolean;
}) {
  const styles = useStyles();
  const picture = useStylePicture();
  return (
    <View
      testID="legend-swatches"
      style={[
        styles.swatches,
        // Edged in the map style's ink on its halo, as its words (UI Director, 2026-12-11).
        { borderColor: picture.text, ...mapMarkHalo(picture) },
        onHead && styles.headSwatches,
      ]}
    >
      {stops.map((stop) => (
        <View
          key={stop.label}
          testID="legend-swatch"
          style={{ width: size, height: size, backgroundColor: imageryColor(stop.color, picture) }}
        />
      ))}
    </View>
  );
}

const useStyles = makeUiStyles((ui) => ({
  legends: { maxWidth: '100%', gap: spacing.sm, alignItems: 'flex-start' },
  folded: { maxWidth: '100%' },
  open: { width: LEGEND.width, maxWidth: '100%', gap: spacing.xs },
  // The head on the HUD (mapChrome.legend.head: the surface and ink tokens, the side padding).
  toggle: {
    minHeight: LEGEND.line,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    maxWidth: '100%',
    paddingHorizontal: LEGEND.head.pad,
    borderRadius: ui.radius.md,
    borderWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors['hud-border'],
    backgroundColor: ui.colors[LEGEND.head.surface],
  },
  headName: { ...uiText('mapLabel'), color: ui.colors[HEAD_INK] },
  headNote: { ...uiText('mapDetail'), color: ui.colors[HEAD_INK], flexShrink: 1 },
  headSwatches: { borderColor: ui.colors[HEAD_INK], shadowOpacity: 0 },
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
  swatches: { flexDirection: 'row', borderWidth: sizes.hairline },
  name: { flexShrink: 1 },
  stop: { ...uiText('mapDetail'), flexShrink: 1 },
}));
