import {
  MAP_LAYER_GROUP_LABELS,
  chooseMapStyle,
  resetLayerChoices,
  setOverlayOpacity,
  type LayerChoices,
  type LayerPicker as Picker,
  type MapLayer,
  type OverlayId,
  RESET_LAYERS,
} from '@huntclub/shared';
import { ChevronRight, Download, RotateCcw } from 'lucide-react-native';
import { Pressable, Text, View } from 'react-native';

import { useUiTheme } from '../../../theme';
import { Button } from '../../../ui';
import { ControlIcon } from '../../../ui/icon';
import { BasemapThumb } from '../BasemapThumb';
import { LayerRow } from './LayerRow';
import { MapData } from './LayerPages';
import { useLayersStyles, usePickerStyles } from './layersStyles';
import { SAVED_ON_THIS_PHONE, recentLabel } from './layersWords';

export type LayerPickerProps = {
  picker: Picker;
  choices: LayerChoices;
  onChoicesChange: (choices: LayerChoices) => void;
  /** What Reset to default goes back to. */
  defaults: LayerChoices | undefined;
  /** Turns an overlay on or off (asking which to turn off past OVERLAY_LIMIT). */
  toggle: (id: OverlayId, on: boolean) => void;
  onInfo: (layer: MapLayer) => void;
  onShowLegend: (id: OverlayId) => void;
  /** The Saved on this phone row's second line and opener; none without saving. */
  saved: { summary: string; onOpen: () => void } | null;
};

/** The Layers sheet's first page: basemaps, Recent, each overlay group, saved maps, Map data. */
export function LayerPicker(props: LayerPickerProps) {
  const { picker, choices, onChoicesChange, toggle, onInfo, onShowLegend, saved } = props;
  const list = useLayersStyles();
  return (
    <>
      <BasemapGroup {...props} />
      <RecentChips {...props} />
      {picker.groups.map((group) => (
        <View key={group.id}>
          <Text accessibilityRole="header" style={list.group}>
            {group.label}
          </Text>
          {group.rows.map((row) => (
            <LayerRow
              key={row.layer.id}
              row={row}
              onChange={(on) => toggle(row.layer.id, on)}
              onOpacity={(step) => onChoicesChange(setOverlayOpacity(choices, row.layer.id, step))}
              onInfo={() => onInfo(row.layer)}
              onLegend={() => onShowLegend(row.layer.id)}
            />
          ))}
        </View>
      ))}
      {saved ? <SavedOnPhoneRow {...saved} /> : null}
      <MapData choices={choices} />
    </>
  );
}

/** The Basemap group's real-tile thumbnails, three to a row; the chosen one ringed in primary. */
function BasemapGroup({ picker, choices, onChoicesChange }: LayerPickerProps) {
  const styles = usePickerStyles();
  const list = useLayersStyles();
  return (
    <View style={styles.basemaps}>
      <Text accessibilityRole="header" style={list.group}>
        {MAP_LAYER_GROUP_LABELS.basemap}
      </Text>
      <View style={styles.thumbs}>
        {picker.basemaps.map((row) => (
          <BasemapThumb
            key={row.style.id}
            row={row}
            onPress={() => onChoicesChange(chooseMapStyle(choices, row.style.id))}
          />
        ))}
      </View>
    </View>
  );
}

/** Recent chips (the last overlays turned on) and Reset to default, at the top of the overlays. */
function RecentChips({ picker, choices, onChoicesChange, defaults, toggle }: LayerPickerProps) {
  const styles = usePickerStyles();
  const list = useLayersStyles();
  if (!picker.recent.length && !picker.canReset) return null;
  return (
    <View style={styles.chips}>
      {picker.recent.map((row) => (
        <Pressable
          key={row.layer.id}
          accessibilityRole="togglebutton"
          accessibilityLabel={recentLabel(row.layer.label)}
          accessibilityState={{ checked: row.on }}
          onPress={() => toggle(row.layer.id, !row.on)}
          style={({ pressed }) => [styles.chip, row.on && styles.chipOn, pressed && list.pressed]}
        >
          <Text style={[styles.chipLabel, row.on && styles.chipLabelOn]}>{row.layer.label}</Text>
        </Pressable>
      ))}
      {picker.canReset ? (
        <Button
          variant="ghost"
          icon={RotateCcw}
          label={RESET_LAYERS}
          onPress={() => onChoicesChange(resetLayerChoices(choices, defaults))}
        />
      ) : null}
    </View>
  );
}

/** The row that opens the maps saved on this phone. */
function SavedOnPhoneRow({ summary, onOpen }: { summary: string; onOpen: () => void }) {
  const list = useLayersStyles();
  const ui = useUiTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${SAVED_ON_THIS_PHONE}. ${summary}`}
      onPress={onOpen}
      style={({ pressed }) => [list.layer, pressed && list.pressed]}
    >
      <ControlIcon icon={Download} size={ui.control.icon} color={ui.colors['muted-foreground']} />
      <View style={list.layerTexts}>
        <Text style={list.layerLabel}>{SAVED_ON_THIS_PHONE}</Text>
        <Text style={list.savedDetail}>{summary}</Text>
      </View>
      <ControlIcon
        icon={ChevronRight}
        size={ui.control.icon}
        color={ui.colors['muted-foreground']}
      />
    </Pressable>
  );
}
