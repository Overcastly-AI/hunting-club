import { UI_BORDER_WIDTH } from '@huntclub/design';
import { formatShortDate } from '@huntclub/shared';
import {
  Check,
  Download,
  Fullscreen,
  Map as MapIcon,
  Pentagon,
  Trash2,
  Users,
  Wind,
  type LucideIcon,
} from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';

import type { LocalClubMapPack } from '../../club/mapPacks';
import { STAND_ICON_COMPONENTS } from '../../components/icons';
import { makeUiStyles, spacing, uiText, useUiTheme } from '../../theme';
import {
  BASEMAP_VIEWS,
  BASEMAP_VIEW_LABELS,
  BASEMAPS,
  baseOf,
  basemapBySource,
  type BasemapView,
} from '../basemaps';
import {
  MAP_LAYER_IDS,
  MAP_LAYER_LABELS,
  type MapLayerId,
  type MapLayerVisibility,
} from '../layers';
import type { MapPack, MapPackStatus } from '../mapPacks';
import { formatBytes } from '../tiles';
import { BasemapThumb } from './BasemapThumb';
import { Badge, Button, Empty, Sheet, Switch, type BadgeVariant } from '../../ui';
import { ControlIcon } from '../../ui/icon';

type Props = {
  visible: boolean;
  basemap: BasemapView;
  /** Which layers are drawn over the basemap. */
  layers: MapLayerVisibility;
  onLayerChange: (layer: MapLayerId, on: boolean) => void;
  /** The layers this map has (Club areas only where the club's areas have outlines). */
  available?: readonly MapLayerId[];
  /** Frames the club's ground (its map pack, or its stands); unset with nothing to frame. */
  onFitProperty?: () => void;
  packs: readonly MapPack[];
  /** The club's map pack for this basemap, when one is downloaded. */
  clubPack?: LocalClubMapPack;
  progress: Record<string, number>;
  onSelect: (view: BasemapView) => void;
  onDownload: () => void;
  onDelete: (id: string) => void;
  onClose: () => void;
};

/** Each layer's icon in its row. */
const LAYER_ICONS: Record<MapLayerId, LucideIcon> = {
  stands: STAND_ICON_COMPONENTS.ArrowUpFromLine,
  areas: Pentagon,
  hunters: Users,
  scent: Wind,
};

export function packStatusText(pack: MapPack, percentage: number | undefined): string {
  if (pack.status === 'failed') return 'Download failed';
  if (pack.status === 'downloading') return `Downloading ${Math.floor(percentage ?? 0)}%`;
  return pack.sizeBytes ? `Ready offline, ${formatBytes(pack.sizeBytes)}` : 'Ready offline';
}

/** The badge tone beside a downloaded area's status (the word says it too). */
export const PACK_STATUS_TONE: Record<MapPackStatus, BadgeVariant> = {
  complete: 'success',
  downloading: 'info',
  failed: 'warning',
};

/** "Club map: downloaded Nov 26, 48 MB". */
export function clubPackText(pack: LocalClubMapPack): string {
  const date = formatShortDate(new Date(pack.downloadedAt));
  return `Club map: downloaded ${date}, ${formatBytes(pack.sizeBytes)}`;
}

/** What is saved on this phone: the heading, then the club's map and each downloaded area. */
export const SAVED_ON_THIS_PHONE = 'Saved on this phone';

/** The Layers button that frames the club's ground. */
export const FIT_PROPERTY = 'Fit property';

/**
 * Map layers (docs/DESIGN.md "Map chrome" 3, "Phone, layers open"): the three basemap
 * thumbnails, Fit property, the on/off rows for what is drawn over them (stands, club areas,
 * hunters, your scent), then the maps saved on this phone so they work offline.
 */
export function LayersSheet({
  visible,
  basemap,
  layers,
  onLayerChange,
  available = MAP_LAYER_IDS,
  onFitProperty,
  packs,
  clubPack,
  progress,
  onSelect,
  onDownload,
  onDelete,
  onClose,
}: Props) {
  const styles = useStyles();
  const confirmDelete = (pack: MapPack) =>
    Alert.alert('Delete this area?', `${pack.name} will no longer work without internet.`, [
      { text: 'Keep', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => onDelete(pack.id) },
    ]);

  return (
    <Sheet visible={visible} title="Map layers" onClose={onClose}>
      <View style={styles.thumbs}>
        {BASEMAP_VIEWS.map((view) => (
          <BasemapThumb
            key={view}
            view={view}
            label={BASEMAP_VIEW_LABELS[view]}
            selected={view === basemap}
            onPress={() => onSelect(view)}
          />
        ))}
      </View>
      <Text style={styles.credit}>Map data: {BASEMAPS[baseOf(basemap)].attribution}</Text>
      {onFitProperty ? (
        <Button variant="outline" icon={Fullscreen} label={FIT_PROPERTY} onPress={onFitProperty} />
      ) : null}

      <View style={styles.rows}>
        {available.map((id) => (
          <LayerRow
            key={id}
            label={MAP_LAYER_LABELS[id]}
            icon={LAYER_ICONS[id]}
            on={layers[id]}
            onChange={(on) => onLayerChange(id, on)}
          />
        ))}
      </View>

      <Text accessibilityRole="header" style={styles.heading}>
        {SAVED_ON_THIS_PHONE}
      </Text>
      {packs.length === 0 && !clubPack ? (
        <Empty icon={MapIcon} title="No areas saved yet">
          Download the area you hunt so the map works with no signal.
        </Empty>
      ) : (
        <View style={styles.rows}>
          {clubPack ? (
            <SavedRow icon={Check} title="Club map" detail={clubPackText(clubPack)} />
          ) : null}
          {packs.map((pack) => (
            <SavedRow
              key={pack.id}
              icon={Download}
              title={`${pack.name}, ${basemapBySource(pack.source)?.label ?? pack.source}`}
              status={
                <Badge
                  variant={PACK_STATUS_TONE[pack.status]}
                  label={packStatusText(pack, progress[pack.id])}
                />
              }
            >
              <Button
                variant="outline"
                icon={Trash2}
                label="Delete"
                accessibilityHint={`Deletes ${pack.name} from this phone`}
                onPress={() => confirmDelete(pack)}
              />
            </SavedRow>
          ))}
        </View>
      )}
      <Button
        variant="default"
        icon={Download}
        label="Download the map for this area"
        onPress={onDownload}
      />
    </Sheet>
  );
}

/**
 * A layer's on/off row, 48 tall: icon, label and the Switch. The whole row is the switch (its
 * hit area), so the Switch inside only draws the state (the knob's side says it, not colour alone).
 */
function LayerRow({
  label,
  icon,
  on,
  onChange,
}: {
  label: string;
  icon: LucideIcon;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  const styles = useStyles();
  const ui = useUiTheme();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: on }}
      onPress={() => onChange(!on)}
      style={({ pressed }) => [styles.layer, pressed && styles.pressed]}
    >
      <ControlIcon icon={icon} size={ui.control.icon} color={ui.colors['muted-foreground']!} />
      <Text style={styles.layerLabel}>{label}</Text>
      <Switch checked={on} />
    </Pressable>
  );
}

/** One thing saved on the phone: a row under a hairline, not a card. */
function SavedRow({
  icon: Icon,
  title,
  detail,
  status,
  children,
}: {
  icon: LucideIcon;
  title: string;
  detail?: string;
  status?: ReactNode;
  children?: ReactNode;
}) {
  const styles = useStyles();
  const ui = useUiTheme();
  return (
    <View style={styles.saved}>
      <View style={styles.savedHead}>
        <ControlIcon icon={Icon} size={ui.control.icon} color={ui.colors['muted-foreground']!} />
        <View style={styles.savedTexts}>
          <Text style={styles.savedTitle}>{title}</Text>
          {detail ? <Text style={styles.savedDetail}>{detail}</Text> : null}
          {status ?? null}
        </View>
      </View>
      {children ?? null}
    </View>
  );
}

const useStyles = makeUiStyles((ui) => ({
  thumbs: { flexDirection: 'row', gap: spacing.sm },
  rows: { borderBottomWidth: UI_BORDER_WIDTH, borderColor: ui.colors.border },
  heading: { ...uiText('sectionHead'), color: ui.colors['muted-foreground'] },
  credit: { ...uiText('small'), color: ui.colors['muted-foreground'] },
  layer: {
    minHeight: ui.control.listRow,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    borderTopWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors.border,
  },
  pressed: { backgroundColor: ui.colors.accent },
  layerLabel: { ...uiText('body'), color: ui.colors.foreground, flex: 1 },
  saved: {
    minHeight: ui.control.listRow,
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs / 2,
    borderTopWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors.border,
  },
  savedHead: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm + spacing.xs },
  savedTexts: { flex: 1, gap: spacing.xs },
  savedTitle: { ...uiText('label'), color: ui.colors.foreground },
  savedDetail: { ...uiText('small'), color: ui.colors['muted-foreground'] },
}));
