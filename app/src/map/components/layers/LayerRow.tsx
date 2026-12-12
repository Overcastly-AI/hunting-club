import {
  LEGEND_WORDS,
  OPACITY_STEP_LABELS,
  OPACITY_STEPS,
  layerInfoLabel,
  type OpacityStep,
  type OverlayRow,
} from '@huntclub/shared';
import { Info } from 'lucide-react-native';
import { Pressable, Text, View } from 'react-native';

import { useUiTheme } from '../../../theme';
import { Badge, Button, Switch, Tabs, TabsList, TabsTrigger } from '../../../ui';
import { ControlIcon } from '../../../ui/icon';
import { LAYER_ICONS } from './layerIcons';
import { useLayerRowStyles, useLayersStyles } from './layersStyles';

type Props = {
  row: OverlayRow;
  onChange: (on: boolean) => void;
  onOpacity: (step: OpacityStep) => void;
  onInfo: () => void;
  onLegend: () => void;
};

/**
 * An overlay's row, at least 48 tall: icon, label (16, the row's whole width so it never wraps
 * for a badge) over its second line, the Offline or Needs signal badge beside its source line
 * (13, muted); Info (its own 48 target) and the Switch. The whole row but Info is the switch
 * (its hit area), so the Switch inside only draws the state (the knob's side says it, not colour
 * alone). On, with an opacity, it shows Low, Medium, Full under it across the row's whole width,
 * and Legend on its own line under them for a layer with one: beside them it squeezed the steps
 * until "Medium" broke (UAT 2026-12-11, Hybrid with public land), as the web's row is laid out.
 */
export function LayerRow(props: Props) {
  const styles = useLayerRowStyles();
  const { row, onChange, onInfo } = props;
  const { layer, on, unavailable } = row;
  const list = useLayersStyles();
  const disabled = unavailable !== null;
  const press = ({ pressed }: { pressed: boolean }) => [pressed && list.pressed];
  return (
    <View testID={`layer-row-${layer.id}`} style={styles.layerBlock}>
      <View style={styles.layerLine}>
        <LayerSwitchRow row={row} onChange={onChange} />
        <Button
          variant="ghost"
          size="icon"
          icon={Info}
          label={layerInfoLabel(layer)}
          onPress={onInfo}
        />
        {/* The switch's end of the row toggles too; the row above is what a screen reader hears. */}
        <Pressable
          accessible={false}
          importantForAccessibility="no"
          accessibilityElementsHidden
          disabled={disabled}
          onPress={() => onChange(!on)}
          style={(state) => [styles.layerSwitch, ...press(state)]}
        >
          <Switch checked={on} disabled={disabled} />
        </Pressable>
      </View>
      <LayerRowSteps {...props} />
    </View>
  );
}

/** The row's switch: icon, label, and the badge beside its source line (or why it is off). */
function LayerSwitchRow({ row, onChange }: Pick<Props, 'row' | 'onChange'>) {
  const styles = useLayerRowStyles();
  const list = useLayersStyles();
  const ui = useUiTheme();
  const { layer, on, badge, unavailable } = row;
  const disabled = unavailable !== null;
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={layer.label}
      accessibilityHint={unavailable ?? layer.sourceLine}
      accessibilityState={{ checked: on, disabled }}
      disabled={disabled}
      onPress={() => onChange(!on)}
      style={({ pressed }) => [styles.layerMain, pressed && list.pressed]}
    >
      <ControlIcon
        icon={LAYER_ICONS[layer.icon]}
        size={ui.control.icon}
        color={ui.colors['muted-foreground']}
      />
      <View style={list.layerTexts}>
        <Text style={[list.layerLabel, disabled && list.muted]}>{layer.label}</Text>
        <View testID={`layer-second-line-${layer.id}`} style={styles.secondLine}>
          {badge ? <Badge variant={badge.tone} label={badge.label} /> : null}
          <Text style={[list.savedDetail, styles.sourceLine]}>
            {unavailable ?? layer.sourceLine}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

/** Under an overlay that is on: Low, Medium, Full, then Legend for a layer with one. */
function LayerRowSteps({ row, onOpacity, onLegend }: Props) {
  const styles = useLayerRowStyles();
  const { layer } = row;
  if (!row.opacity && !row.legend) return null;
  return (
    <View style={styles.expanded}>
      {row.opacity ? (
        <View testID={`layer-opacity-${layer.id}`} style={styles.opacityBox}>
          <Tabs value={row.opacity} onValueChange={onOpacity}>
            <TabsList style={styles.opacity}>
              {OPACITY_STEPS.map((step) => (
                <TabsTrigger key={step} value={step} label={OPACITY_STEP_LABELS[step]} />
              ))}
            </TabsList>
          </Tabs>
        </View>
      ) : null}
      {row.legend ? (
        <View testID={`layer-legend-${layer.id}`} style={styles.legend}>
          <Button
            variant="ghost"
            label={LEGEND_WORDS.show}
            accessibilityHint={LEGEND_WORDS.showHint(layer.label)}
            onPress={onLegend}
          />
        </View>
      ) : null}
    </View>
  );
}
