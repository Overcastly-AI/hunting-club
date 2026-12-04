import { joinMeta, mapPackMeta, UI_BORDER_WIDTH } from '@huntclub/design';
import { formatShortDate, pluralize } from '@huntclub/shared';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Fullscreen,
  Map as MapIcon,
  Pentagon,
  Trash2,
  Users,
  Wind,
  type LucideIcon,
} from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';

import { CLUB_MAP_TITLE, type LocalClubMapPack } from '../../club/mapPacks';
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
  /** Opens (or turns) to the Saved on this phone page when it changes (the dev-only screenshot mode). */
  openSaved?: boolean;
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

/** The club map row's second line, under its Club map title: "Downloaded Nov 26 · 48 MB". */
export const clubPackText = (pack: LocalClubMapPack): string =>
  mapPackMeta(
    `Downloaded ${formatShortDate(new Date(pack.downloadedAt))}`,
    formatBytes(pack.sizeBytes),
  );

/** What is saved on this phone: the heading, then the club's map and each downloaded area. */
export const SAVED_ON_THIS_PHONE = 'Saved on this phone';

/** The Layers button that frames the club's ground. */
export const FIT_PROPERTY = 'Fit property';

/** The Saved on this phone row's second line: the club's map, else how many areas, else none. */
export function savedSummary(packs: readonly MapPack[], clubPack?: LocalClubMapPack): string {
  if (clubPack) return joinMeta([CLUB_MAP_TITLE, clubPackText(clubPack)]);
  if (packs.length) return pluralize(packs.length, 'area');
  return 'None yet';
}

/** The Back button's spoken name on the saved maps page. */
export const BACK_TO_LAYERS = 'Back to map layers';

/**
 * Map layers (redesign spec 6.8), a half-height sheet: Fit property in its header beside Close,
 * the three 72 x 48 basemap thumbnails (the chosen one ringed in primary), the credit, a 48 px
 * row with a Switch for each thing drawn over them (stands, club areas, hunters, wind and your
 * scent), then the maps saved on this phone, a row that opens them (so they work offline): each
 * downloaded area with its state and Delete, and Download the map for this area.
 */
export function LayersSheet({
  visible,
  openSaved = false,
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
  const ui = useUiTheme();
  const [saved, setSaved] = useState(openSaved);
  // A new request applies during render (no effect round trip), as MapScreen's panel does.
  const [lastOpenSaved, setLastOpenSaved] = useState(openSaved);
  if (openSaved !== lastOpenSaved) {
    setLastOpenSaved(openSaved);
    setSaved(openSaved);
  }
  const close = () => {
    setSaved(false);
    onClose();
  };
  const confirmDelete = (pack: MapPack) =>
    Alert.alert('Delete this area?', `${pack.name} will no longer work without internet.`, [
      { text: 'Keep', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => onDelete(pack.id) },
    ]);

  if (saved) {
    return (
      <Sheet
        visible={visible}
        title={SAVED_ON_THIS_PHONE}
        onClose={close}
        headerAction={
          <Button
            variant="ghost"
            size="icon-sm"
            icon={ChevronLeft}
            label={BACK_TO_LAYERS}
            onPress={() => setSaved(false)}
          />
        }
      >
        {packs.length === 0 && !clubPack ? (
          <Empty icon={MapIcon} title="No areas saved yet">
            Download the area you hunt so the map works with no signal.
          </Empty>
        ) : (
          <View style={styles.rows}>
            {clubPack ? (
              <SavedRow icon={Check} title={CLUB_MAP_TITLE} detail={clubPackText(clubPack)} />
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

  return (
    <Sheet
      visible={visible}
      title="Map layers"
      onClose={close}
      headerAction={
        onFitProperty ? (
          <Button
            variant="ghost"
            size="icon-sm"
            icon={Fullscreen}
            label={FIT_PROPERTY}
            onPress={onFitProperty}
          />
        ) : null
      }
    >
      <View style={styles.basemaps}>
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
      </View>
      <View>
        {available.map((id) => (
          <LayerRow
            key={id}
            label={MAP_LAYER_LABELS[id]}
            icon={LAYER_ICONS[id]}
            on={layers[id]}
            onChange={(on) => onLayerChange(id, on)}
          />
        ))}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${SAVED_ON_THIS_PHONE}. ${savedSummary(packs, clubPack)}`}
          onPress={() => setSaved(true)}
          style={({ pressed }) => [styles.layer, pressed && styles.pressed]}
        >
          <ControlIcon
            icon={Download}
            size={ui.control.icon}
            color={ui.colors['muted-foreground']}
          />
          <View style={styles.layerTexts}>
            <Text style={styles.layerLabel}>{SAVED_ON_THIS_PHONE}</Text>
            <Text style={styles.savedDetail}>{savedSummary(packs, clubPack)}</Text>
          </View>
          <ControlIcon
            icon={ChevronRight}
            size={ui.control.icon}
            color={ui.colors['muted-foreground']}
          />
        </Pressable>
      </View>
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
      <ControlIcon icon={icon} size={ui.control.icon} color={ui.colors['muted-foreground']} />
      <Text style={[styles.layerLabel, styles.layerTexts]}>{label}</Text>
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
        <ControlIcon icon={Icon} size={ui.control.icon} color={ui.colors['muted-foreground']} />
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
  basemaps: { gap: spacing[2] },
  thumbs: { flexDirection: 'row', gap: spacing[3] },
  rows: { borderBottomWidth: UI_BORDER_WIDTH, borderColor: ui.colors.border },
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
  layerTexts: { flex: 1 },
  layerLabel: { ...uiText('body'), color: ui.colors.foreground },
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
