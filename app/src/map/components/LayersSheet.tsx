import { joinMeta, mapPackMeta, UI_BORDER_WIDTH } from '@huntclub/design';
import {
  APP_LABELS,
  chooseMapStyle,
  formatShortDate,
  layerAttribution,
  layerInfoLabel,
  layerInfoLines,
  layerPicker,
  creditLine,
  mapCredits,
  LEGEND_WORDS,
  MAP_DATA_WORDS,
  MAP_LAYER_GROUP_LABELS,
  OPACITY_STEP_LABELS,
  OPACITY_STEPS,
  OVERLAY_LAYERS,
  OVERLAY_LIMIT_PROMPT,
  overlaysToMakeRoom,
  pluralize,
  OVERLAY_LIMIT,
  resetLayerChoices,
  setOverlayOpacity,
  swapOverlay,
  switchOverlay,
  TILE_SERVICES,
  sourceLabel,
  type LayerChoices,
  type MapLayer,
  type OpacityStep,
  type OverlayIconName,
  type OverlayId,
  type OverlayRow,
  type DrawnOverlayId,
  type TileServiceId,
} from '@huntclub/shared';
import { useTileHost } from '@huntclub/shared/useTileHost';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Droplets,
  Info,
  Map as MapIcon,
  MapPin,
  Mountain,
  Pentagon,
  RefreshCw,
  RotateCcw,
  Route,
  Spline,
  Trash2,
  Trees,
  Users,
  Wind,
  type LucideIcon,
} from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';

import { CLUB_MAP_TITLE, clubPackTitle, type LocalClubMapPack } from '../../club/mapPacks';
import { STAND_ICON_COMPONENTS } from '../../components/icons';
import { NotEnoughSpaceError } from '../../storage/diskSpace';
import { makeUiStyles, spacing, uiText, useUiTheme } from '../../theme';
import { savedAreasOf, type MapPack, type MapPackStatus } from '../mapPacks';
import { formatBytes } from '../tiles';
import { BasemapThumb } from './BasemapThumb';
import {
  Badge,
  Button,
  Empty,
  Sheet,
  Switch,
  Tabs,
  TabsList,
  TabsTrigger,
  type BadgeVariant,
} from '../../ui';
import { ControlIcon } from '../../ui/icon';

type Props = {
  visible: boolean;
  /** Opens (or turns) to the Saved on this phone page when it changes (the dev-only screenshot mode). */
  openSaved?: boolean;
  /** The basemap, each overlay's switch and opacity, and Recent (shared LayerChoices). */
  choices: LayerChoices;
  onChoicesChange: (choices: LayerChoices) => void;
  /** Puts an overlay's legend chip back on the map (its row's Legend button) and closes Layers. */
  onShowLegend: (id: OverlayId) => void;
  /** Overlays this map has nothing for (Club zones where the club's zones have no outlines). */
  hidden?: readonly OverlayId[];
  /** What Reset to default goes back to: the catalog's (the Map tab), or the club map's Hybrid. */
  defaults?: LayerChoices;
  packs: readonly MapPack[];
  /** The club's map packs for this basemap downloaded here (one per property). */
  clubPacks?: readonly LocalClubMapPack[];
  progress: Record<string, number>;
  /**
   * The Saved on this phone row and page, where zones are downloaded and deleted (the Map tab).
   * Without them (the club map editor) the badges still read what is saved.
   */
  saving?: {
    onDownload: () => void;
    onDelete: (id: string) => void;
    /** Picks a failed download up where it stopped (rejects: no room on the phone). */
    onRetry: (id: string) => Promise<void>;
  };
  onClose: () => void;
};

/** The catalog's overlay icon names, as components. */
const LAYER_ICONS: Record<OverlayIconName, LucideIcon> = {
  ...STAND_ICON_COMPONENTS,
  Pentagon,
  Users,
  Wind,
  Trees,
  Route,
  Droplets,
  Spline,
  Mountain,
  MapPin,
};

/** The alert's title when Retry is refused (no room on the phone: its message says how much). */
export const RETRY_REFUSED = 'Could not retry the download';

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

/**
 * What is saved on this phone: the heading, then the club's map and each downloaded area. The
 * shared APP_LABELS word, as the web admin names it.
 */
export const SAVED_ON_THIS_PHONE = APP_LABELS.savedOnThisPhone;

/**
 * The Saved on this phone row's second line: the club's map (or how many club maps, one per
 * property), else how many zones, else none.
 */
export function savedSummary(
  packs: readonly MapPack[],
  clubPacks: readonly LocalClubMapPack[] = [],
): string {
  const [only] = clubPacks;
  if (only && clubPacks.length === 1) return joinMeta([clubPackTitle(only), clubPackText(only)]);
  if (clubPacks.length) return pluralize(clubPacks.length, CLUB_MAP_TITLE.toLowerCase());
  if (packs.length) return pluralize(packs.length, 'zone');
  return 'None yet';
}

/** The Back button's spoken name on the saved maps and Info pages. */
export const BACK_TO_LAYERS = 'Back to map layers';

/** The button that puts the catalog's defaults back. */
export const RESET_LAYERS = 'Reset to default';

/** A Recent chip's spoken name. */
export const recentLabel = (label: string) => `Recent: ${label}`;

/**
 * Whether a basemap or a cached overlay works offline on this phone: any saved area of it (the
 * shared savedAreasOf, the rule the map's "Not saved for no-signal use" line reads too).
 */
const savedOnPhone =
  (packs: readonly MapPack[], clubPacks?: readonly LocalClubMapPack[]) =>
  (service: TileServiceId): boolean =>
    savedAreasOf(TILE_SERVICES[service].source, packs, clubPacks).length > 0;

/**
 * Map layers (redesign spec 6.8; docs/research/map-layers-2026-12-05.md "Layer picker spec"),
 * drawn from the shared picker model (`layerPicker`), as the web's Layers panel is (Fit property
 * is a map control, MapControls): the Basemap group's real-tile thumbnails (BASEMAP_THUMB, three
 * to a row; the chosen one ringed in primary); Recent chips (the last overlays turned on) and Reset to default, at the top
 * of the overlays; each other group's 48 px rows (icon, label over its source line, Offline or, with no signal, Needs signal, Info, Switch;
 * the whole row toggles, and an overlay that is on and offers it shows Low, Medium, Full); the
 * maps saved on this phone, a row that opens them (each downloaded area with its state and
 * Delete, and Download the map for this area); then the Map data line of the layers that are on.
 * Info opens a page with the layer's catalog words.
 */
export function LayersSheet({
  visible,
  openSaved = false,
  choices,
  onChoicesChange,
  onShowLegend,
  hidden,
  defaults,
  packs,
  clubPacks = [],
  progress,
  saving,
  onClose,
}: Props) {
  const styles = useStyles();
  const ui = useUiTheme();
  const [saved, setSaved] = useState(openSaved);
  // The layer whose Info page is open.
  const [info, setInfo] = useState<MapLayer | null>(null);
  // The overlay waiting to go on while the hunter picks one to turn off (OVERLAY_LIMIT).
  const [making, setMaking] = useState<{ on: OverlayId; off: DrawnOverlayId[] } | null>(null);
  // A new request applies during render (no effect round trip), as MapScreen's panel does.
  const [lastOpenSaved, setLastOpenSaved] = useState(openSaved);
  if (openSaved !== lastOpenSaved) {
    setLastOpenSaved(openSaved);
    setSaved(openSaved);
  }
  const close = () => {
    setSaved(false);
    setInfo(null);
    setMaking(null);
    onClose();
  };
  const { missing, signal } = useTileHost(visible);
  const picker = layerPicker(choices, {
    surface: 'app',
    saved: savedOnPhone(packs, clubPacks),
    missing,
    signal,
    ...(hidden ? { hidden } : {}),
    ...(defaults ? { defaults } : {}),
  });
  const toggle = (id: OverlayId, on: boolean) => {
    const off = on ? overlaysToMakeRoom(choices, id, OVERLAY_LIMIT) : [];
    if (off.length) setMaking({ on: id, off });
    else onChoicesChange(switchOverlay(choices, id, on));
  };
  const back = (
    <Button
      variant="ghost"
      size="icon-sm"
      icon={ChevronLeft}
      label={BACK_TO_LAYERS}
      onPress={() => {
        setSaved(false);
        setInfo(null);
        setMaking(null);
      }}
    />
  );
  const confirmDelete = (pack: MapPack) =>
    Alert.alert('Delete this area?', `${pack.name} will no longer work without internet.`, [
      { text: 'Keep', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => saving?.onDelete(pack.id) },
    ]);

  const retry = (pack: MapPack) =>
    saving?.onRetry(pack.id).catch((error: unknown) => {
      if (error instanceof NotEnoughSpaceError) Alert.alert(RETRY_REFUSED, error.message);
    });

  if (saved && saving) {
    return (
      <Sheet
        visible={visible}
        steady
        title={SAVED_ON_THIS_PHONE}
        onClose={close}
        headerAction={back}
      >
        {packs.length === 0 && clubPacks.length === 0 ? (
          <Empty icon={MapIcon} title="No areas saved yet">
            Download the zone you hunt so the map works with no signal.
          </Empty>
        ) : (
          <View style={styles.rows}>
            {clubPacks.map((pack) => (
              <SavedRow
                key={pack.packId}
                icon={Check}
                title={clubPackTitle(pack)}
                detail={clubPackText(pack)}
              />
            ))}
            {packs.map((pack) => (
              <SavedRow
                key={pack.id}
                icon={Download}
                title={`${pack.name}, ${sourceLabel(pack.source)}`}
                status={
                  <Badge
                    variant={PACK_STATUS_TONE[pack.status]}
                    label={packStatusText(pack, progress[pack.id])}
                  />
                }
              >
                <View style={styles.savedActions}>
                  {pack.status === 'failed' ? (
                    <Button
                      variant="outline"
                      icon={RefreshCw}
                      label="Retry"
                      accessibilityHint={`Downloads the rest of ${pack.name}`}
                      onPress={() => void retry(pack)}
                    />
                  ) : null}
                  <Button
                    variant="outline"
                    icon={Trash2}
                    label="Delete"
                    accessibilityHint={`Deletes ${pack.name} from this phone`}
                    onPress={() => confirmDelete(pack)}
                  />
                </View>
              </SavedRow>
            ))}
          </View>
        )}
        <Button
          variant="default"
          icon={Download}
          label="Download the map for this area"
          onPress={saving.onDownload}
        />
      </Sheet>
    );
  }

  if (making) {
    const turningOn = OVERLAY_LAYERS[making.on];
    return (
      <Sheet
        visible={visible}
        steady
        title={OVERLAY_LIMIT_PROMPT.title}
        onClose={close}
        headerAction={back}
      >
        <Text style={styles.infoText}>{OVERLAY_LIMIT_PROMPT.body(turningOn.label)}</Text>
        <View style={styles.rows}>
          {making.off.map((id) => {
            const layer = OVERLAY_LAYERS[id];
            return (
              <Pressable
                key={id}
                accessibilityRole="button"
                accessibilityLabel={OVERLAY_LIMIT_PROMPT.turnOff(layer.label)}
                onPress={() => {
                  setMaking(null);
                  onChoicesChange(swapOverlay(choices, id, making.on));
                }}
                style={({ pressed }) => [styles.layer, pressed && styles.pressed]}
              >
                <ControlIcon
                  icon={LAYER_ICONS[layer.icon]}
                  size={ui.control.icon}
                  color={ui.colors['muted-foreground']}
                />
                <View style={styles.layerTexts}>
                  <Text style={styles.layerLabel}>{layer.label}</Text>
                  <Text style={styles.savedDetail}>{layer.sourceLine}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
        <Button
          variant="outline"
          label={OVERLAY_LIMIT_PROMPT.cancel}
          onPress={() => setMaking(null)}
        />
      </Sheet>
    );
  }

  if (info) {
    return (
      <Sheet visible={visible} steady title={info.label} onClose={close} headerAction={back}>
        <View style={styles.info}>
          {layerInfoLines(info).map((line) => (
            <View key={line.term} style={styles.infoLine}>
              <Text style={styles.infoTerm}>{line.term}</Text>
              <Text style={styles.infoText}>{line.text}</Text>
            </View>
          ))}
        </View>
      </Sheet>
    );
  }

  return (
    <Sheet visible={visible} steady title={APP_LABELS.layers} onClose={close}>
      <View style={styles.basemaps}>
        <Text accessibilityRole="header" style={styles.group}>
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
      {picker.recent.length || picker.canReset ? (
        <View style={styles.chips}>
          {picker.recent.map((row) => (
            <Pressable
              key={row.layer.id}
              accessibilityRole="togglebutton"
              accessibilityLabel={recentLabel(row.layer.label)}
              accessibilityState={{ checked: row.on }}
              onPress={() => toggle(row.layer.id, !row.on)}
              style={({ pressed }) => [
                styles.chip,
                row.on && styles.chipOn,
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.chipLabel, row.on && styles.chipLabelOn]}>
                {row.layer.label}
              </Text>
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
      ) : null}
      {picker.groups.map((group) => (
        <View key={group.id}>
          <Text accessibilityRole="header" style={styles.group}>
            {group.label}
          </Text>
          {group.rows.map((row) => (
            <LayerRow
              key={row.layer.id}
              row={row}
              onChange={(on) => toggle(row.layer.id, on)}
              onOpacity={(step) => onChoicesChange(setOverlayOpacity(choices, row.layer.id, step))}
              onInfo={() => setInfo(row.layer)}
              onLegend={() => onShowLegend(row.layer.id)}
            />
          ))}
        </View>
      ))}
      {saving ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${SAVED_ON_THIS_PHONE}. ${savedSummary(packs, clubPacks)}`}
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
            <Text style={styles.savedDetail}>{savedSummary(packs, clubPacks)}</Text>
          </View>
          <ControlIcon
            icon={ChevronRight}
            size={ui.control.icon}
            color={ui.colors['muted-foreground']}
          />
        </Pressable>
      ) : null}
      <MapData choices={choices} />
    </Sheet>
  );
}

/**
 * An overlay's row, at least 48 tall: icon, label (16, the row's whole width so it never wraps
 * for a badge) over its second line, the Offline or Needs signal badge beside its source line
 * (13, muted); Info (its own 48 target) and the Switch. The whole row but Info is the switch
 * (its hit area), so the Switch inside only draws the state (the knob's side says it, not colour
 * alone). On, with an opacity, it shows Low, Medium, Full under it across the row's whole width,
 * and Legend on its own line under them for a layer with one: beside them it squeezed the steps
 * until "Medium" broke (UAT 2026-12-11, Hybrid with public land), as the web's row is laid out.
 */
function LayerRow({
  row,
  onChange,
  onOpacity,
  onInfo,
  onLegend,
}: {
  row: OverlayRow;
  onChange: (on: boolean) => void;
  onOpacity: (step: OpacityStep) => void;
  onInfo: () => void;
  onLegend: () => void;
}) {
  const styles = useStyles();
  const ui = useUiTheme();
  const { layer, on, badge, unavailable } = row;
  const disabled = unavailable !== null;
  const press = ({ pressed }: { pressed: boolean }) => [pressed && styles.pressed];
  return (
    <View testID={`layer-row-${layer.id}`} style={styles.layerBlock}>
      <View style={styles.layerLine}>
        <Pressable
          accessibilityRole="switch"
          accessibilityLabel={layer.label}
          accessibilityHint={unavailable ?? layer.sourceLine}
          accessibilityState={{ checked: on, disabled }}
          disabled={disabled}
          onPress={() => onChange(!on)}
          style={(state) => [styles.layerMain, ...press(state)]}
        >
          <ControlIcon
            icon={LAYER_ICONS[layer.icon]}
            size={ui.control.icon}
            color={ui.colors['muted-foreground']}
          />
          <View style={styles.layerTexts}>
            <Text style={[styles.layerLabel, disabled && styles.muted]}>{layer.label}</Text>
            <View testID={`layer-second-line-${layer.id}`} style={styles.secondLine}>
              {badge ? <Badge variant={badge.tone} label={badge.label} /> : null}
              <Text style={[styles.savedDetail, styles.sourceLine]}>
                {unavailable ?? layer.sourceLine}
              </Text>
            </View>
          </View>
        </Pressable>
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
      {row.opacity || row.legend ? (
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
      ) : null}
    </View>
  );
}

/**
 * The Map data line: the credit of what the map draws, and Show full credits (a 48 px target)
 * for their whole credit under it, as the web's panel has it.
 */
function MapData({ choices }: { choices: LayerChoices }) {
  const styles = useStyles();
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
  thumbs: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[3] },
  group: {
    ...uiText('label'),
    color: ui.colors['muted-foreground'],
    paddingTop: spacing[2],
    paddingBottom: spacing[1],
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing[2] },
  chip: {
    minHeight: ui.control.hit,
    justifyContent: 'center',
    paddingHorizontal: spacing[4],
    borderRadius: ui.radius.full,
    borderWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors.border,
  },
  chipOn: { borderColor: ui.colors.foreground, backgroundColor: ui.colors.accent },
  chipLabel: { ...uiText('body'), color: ui.colors['muted-foreground'] },
  chipLabelOn: { color: ui.colors.foreground },
  info: { gap: spacing[4] },
  infoLine: { gap: spacing[1] },
  infoTerm: { ...uiText('label'), color: ui.colors.foreground },
  infoText: { ...uiText('body'), color: ui.colors['muted-foreground'] },
  opacity: { alignSelf: 'stretch' },
  // The steps across the row, Legend under them at its start: never beside, never wrapping a step.
  expanded: {
    alignItems: 'stretch',
    gap: spacing[2],
    marginBottom: spacing[2],
  },
  opacityBox: { alignSelf: 'stretch' },
  legend: { alignSelf: 'flex-start' },
  muted: { color: ui.colors['muted-foreground'] },
  rows: { borderBottomWidth: UI_BORDER_WIDTH, borderColor: ui.colors.border },
  credit: { ...uiText('small'), color: ui.colors['muted-foreground'] },
  mapData: { alignItems: 'flex-start' },
  mapDataToggle: { alignSelf: 'flex-start' },
  layer: {
    minHeight: ui.control.listRow,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    borderTopWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors.border,
  },
  layerBlock: { borderTopWidth: UI_BORDER_WIDTH, borderColor: ui.colors.border },
  layerLine: { flexDirection: 'row', alignItems: 'center', gap: spacing[1] },
  layerMain: {
    flex: 1,
    minHeight: ui.control.listRow,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
  },
  layerSwitch: {
    minHeight: ui.control.hit,
    minWidth: ui.control.hit,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  pressed: { backgroundColor: ui.colors.accent },
  layerTexts: { flex: 1 },
  // The badge, then the source line, wrapping under it when the text is large.
  secondLine: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: spacing[2],
  },
  sourceLine: { flexShrink: 1 },
  layerLabel: { ...uiText('body'), color: ui.colors.foreground },
  saved: {
    minHeight: ui.control.listRow,
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs / 2,
    borderTopWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors.border,
  },
  savedActions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  savedHead: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm + spacing.xs },
  savedTexts: { flex: 1, gap: spacing.xs },
  savedTitle: { ...uiText('label'), color: ui.colors.foreground },
  savedDetail: { ...uiText('small'), color: ui.colors['muted-foreground'] },
}));
