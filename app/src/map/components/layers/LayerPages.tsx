import {
  MAP_DATA_WORDS,
  OVERLAY_LAYERS,
  OVERLAY_LIMIT_PROMPT,
  creditLine,
  layerAttribution,
  layerInfoLines,
  mapCredits,
  type DrawnOverlayId,
  type LayerChoices,
  type MapLayer,
  type OverlayId,
} from '@huntclub/shared';
import { useState, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';

import { useUiTheme } from '../../../theme';
import { Button, Sheet } from '../../../ui';
import { ControlIcon } from '../../../ui/icon';
import { LAYER_ICONS } from './layerIcons';
import { useLayersStyles, usePickerStyles } from './layersStyles';

/** The overlay waiting to go on while the hunter picks one to turn off (OVERLAY_LIMIT). */
export type MakingRoom = { on: OverlayId; off: DrawnOverlayId[] };

type PageProps = { visible: boolean; onClose: () => void; back: ReactNode };

/** Pick an overlay to turn off so another can go on (OVERLAY_LIMIT_PROMPT), or Cancel. */
export function OverlayLimitPage({
  visible,
  onClose,
  back,
  making,
  onTurnOff,
  onCancel,
}: PageProps & {
  making: MakingRoom;
  onTurnOff: (id: DrawnOverlayId) => void;
  onCancel: () => void;
}) {
  const list = useLayersStyles();
  const turningOn = OVERLAY_LAYERS[making.on];
  return (
    <Sheet
      visible={visible}
      steady
      title={OVERLAY_LIMIT_PROMPT.title}
      onClose={onClose}
      headerAction={back}
    >
      <Text style={list.infoText}>{OVERLAY_LIMIT_PROMPT.body(turningOn.label)}</Text>
      <View style={list.rows}>
        {making.off.map((id) => (
          <TurnOffRow key={id} id={id} onPress={() => onTurnOff(id)} />
        ))}
      </View>
      <Button variant="outline" label={OVERLAY_LIMIT_PROMPT.cancel} onPress={onCancel} />
    </Sheet>
  );
}

/** An overlay that is on, to turn off so the waiting one can go on. */
function TurnOffRow({ id, onPress }: { id: DrawnOverlayId; onPress: () => void }) {
  const list = useLayersStyles();
  const ui = useUiTheme();
  const layer = OVERLAY_LAYERS[id];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={OVERLAY_LIMIT_PROMPT.turnOff(layer.label)}
      onPress={onPress}
      style={({ pressed }) => [list.layer, pressed && list.pressed]}
    >
      <ControlIcon
        icon={LAYER_ICONS[layer.icon]}
        size={ui.control.icon}
        color={ui.colors['muted-foreground']}
      />
      <View style={list.layerTexts}>
        <Text style={list.layerLabel}>{layer.label}</Text>
        <Text style={list.savedDetail}>{layer.sourceLine}</Text>
      </View>
    </Pressable>
  );
}

/** A layer's Info page: its catalog words. */
export function LayerInfoPage({ visible, onClose, back, info }: PageProps & { info: MapLayer }) {
  const styles = usePickerStyles();
  const list = useLayersStyles();
  return (
    <Sheet visible={visible} steady title={info.label} onClose={onClose} headerAction={back}>
      <View style={styles.info}>
        {layerInfoLines(info).map((line) => (
          <View key={line.term} style={styles.infoLine}>
            <Text style={styles.infoTerm}>{line.term}</Text>
            <Text style={list.infoText}>{line.text}</Text>
          </View>
        ))}
      </View>
    </Sheet>
  );
}

/**
 * The Map data line: the credit of what the map draws, and Show full credits (a 48 px target)
 * for their whole credit under it, as the web's panel has it.
 */
export function MapData({ choices }: { choices: LayerChoices }) {
  const styles = usePickerStyles();
  const [full, setFull] = useState(false);
  return (
    <View testID="map-data" style={styles.mapData}>
      <Text style={styles.credit}>
        {MAP_DATA_WORDS.label}: {creditLine(mapCredits(choices))}
      </Text>
      <Button
        variant="ghost"
        label={full ? MAP_DATA_WORDS.hide : MAP_DATA_WORDS.show}
        onPress={() => setFull(!full)}
        style={styles.mapDataToggle}
      />
      {full ? <Text style={styles.credit}>{layerAttribution(choices)}</Text> : null}
    </View>
  );
}
