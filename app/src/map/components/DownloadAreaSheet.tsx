import { Download } from 'lucide-react-native';
import { useState } from 'react';
import { Text } from 'react-native';

import {
  formatShortDate,
  isRasterOverlay,
  TILE_SERVICES,
  type RasterOverlayId,
  type TileServiceId,
} from '@huntclub/shared';
import { makeUiStyles, uiText } from '../../theme';
import { BASEMAP_IDS, BASEMAPS, type BasemapId } from '../basemaps';
import type { DownloadRequest } from '../offline';
import {
  DETAIL_LEVELS,
  DOWNLOAD_LIMITS,
  downloadServices,
  estimateDownload,
  formatBytes,
  type Bounds,
  type DetailLevel,
} from '../tiles';
import { Button, RadioGroup, RadioGroupItem, Sheet, TextField } from '../../ui';

type LayerChoice = BasemapId | 'both';

const LAYER_CHOICES: { id: LayerChoice; label: string; basemaps: BasemapId[] }[] = [
  ...BASEMAP_IDS.map((id) => ({ id, label: BASEMAPS[id].label, basemaps: [id] })),
  { id: 'both', label: 'Both', basemaps: [...BASEMAP_IDS] },
];

type Props = {
  visible: boolean;
  /** The area on screen when the user tapped download. */
  bounds: Bounds | null;
  /** The cached overlays drawn now (hillshade, water): saved with the basemaps, in the size. */
  overlays?: readonly RasterOverlayId[];
  onStart: (request: DownloadRequest) => Promise<void>;
  onClose: () => void;
  /** What is being saved (default: the area on screen). */
  intro?: string;
};

const DEFAULT_INTRO =
  'Saves the map you can see now so it works with no signal. Maps come free from USGS. Use Wi-Fi if you can.';

/** Total estimate for one detail level across the chosen layers (basemaps and cached overlays). */
export function estimateForLayers(
  bounds: Bounds,
  level: DetailLevel,
  services: readonly TileServiceId[],
) {
  const estimates = services.map((service) => estimateDownload(bounds, level, service));
  return {
    bytes: estimates.reduce((sum, e) => sum + e.bytes, 0),
    tooBig: estimates.some((e) => e.overLimit !== null),
  };
}

const defaultName = () => `Area saved ${formatShortDate(new Date())}`;

/**
 * The line naming the overlays a download saves with the basemaps, else null: "Also saves
 * Hillshade and Water, which are on." (At most the two cached overlays.)
 */
export function overlaysNote(services: readonly TileServiceId[]): string | null {
  const labels = services.filter(isRasterOverlay).map((id) => TILE_SERVICES[id].label);
  if (!labels.length) return null;
  return `Also saves ${labels.join(' and ')}, which ${labels.length === 1 ? 'is' : 'are'} on.`;
}

/** The sheet's title, and the map's way to it from "Not saved for no-signal use". */
export const DOWNLOAD_THIS_AREA = 'Download this area';

/** "Download the map for this area": choose layers and detail, see the size, start. */
export function DownloadAreaSheet({
  visible,
  bounds,
  overlays = [],
  onStart,
  onClose,
  intro = DEFAULT_INTRO,
}: Props) {
  const styles = useStyles();
  const [layer, setLayer] = useState<LayerChoice>('both');
  const [levelId, setLevelId] = useState(DETAIL_LEVELS[DETAIL_LEVELS.length - 1]!.id);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  const basemaps = LAYER_CHOICES.find((c) => c.id === layer)!.basemaps;
  const saved = downloadServices({ basemaps, overlays });
  const estimates = bounds
    ? DETAIL_LEVELS.map((level) => ({ level, ...estimateForLayers(bounds, level, saved) }))
    : [];
  const note = overlaysNote(saved);
  const chosen = estimates.find((e) => e.level.id === levelId);
  const canStart = !!bounds && !!chosen && !chosen.tooBig && !busy;

  const start = async () => {
    if (!bounds || !chosen) return;
    setBusy(true);
    try {
      await onStart({
        name: name.trim() || defaultName(),
        bounds,
        level: chosen.level,
        basemaps,
        ...(overlays.length ? { overlays } : {}),
      });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible={visible} title={DOWNLOAD_THIS_AREA} onClose={onClose}>
      <Text style={styles.body}>{intro}</Text>

      <Text accessibilityRole="header" style={styles.heading}>
        Layers
      </Text>
      <RadioGroup value={layer} onValueChange={setLayer}>
        {LAYER_CHOICES.map((choice) => (
          <RadioGroupItem key={choice.id} value={choice.id} label={choice.label} />
        ))}
      </RadioGroup>
      {note ? <Text style={styles.caption}>{note}</Text> : null}

      <Text accessibilityRole="header" style={styles.heading}>
        Detail
      </Text>
      <RadioGroup value={levelId} onValueChange={setLevelId}>
        {estimates.map(({ level, bytes, tooBig }) => (
          <RadioGroupItem
            key={level.id}
            value={level.id}
            label={level.label}
            detail={tooBig ? 'Too big. Zoom in to a smaller area' : `About ${formatBytes(bytes)}`}
            disabled={tooBig}
          />
        ))}
      </RadioGroup>
      <Text style={styles.caption}>
        Limit: {DOWNLOAD_LIMITS.maxTiles.toLocaleString()} map tiles or{' '}
        {formatBytes(DOWNLOAD_LIMITS.maxBytes)} per layer.
      </Text>

      <TextField
        label="Name this area (optional)"
        value={name}
        onChangeText={setName}
        maxLength={40}
      />

      <Button
        variant="default"
        size="lg"
        icon={Download}
        label={busy ? 'Starting download…' : 'Download'}
        detail={chosen && !chosen.tooBig ? `About ${formatBytes(chosen.bytes)}` : undefined}
        loading={busy}
        disabled={!busy && !canStart}
        onPress={() => void start()}
      />
    </Sheet>
  );
}

const useStyles = makeUiStyles((ui) => ({
  heading: { ...uiText('sectionHead'), color: ui.colors['muted-foreground'] },
  body: { ...uiText('body'), color: ui.colors['muted-foreground'] },
  caption: { ...uiText('small'), color: ui.colors['muted-foreground'] },
}));
