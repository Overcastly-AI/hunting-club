import { Download } from 'lucide-react-native';
import { useState } from 'react';
import { Text } from 'react-native';

import {
  BASEMAP_LAYERS,
  basemapServices,
  formatShortDate,
  TILE_SERVICES,
  type TileServiceId,
} from '@huntclub/shared';
import { makeUiStyles, uiText } from '../../theme';
import type { DownloadRequest } from '../offline';
import { NotEnoughSpaceError } from '../../storage/diskSpace';
import {
  DETAIL_LEVELS,
  DOWNLOAD_LIMITS,
  downloadServices,
  estimateForLayers,
  formatBytes,
  type Bounds,
} from '../tiles';
import { Button, LiveText, RadioGroup, RadioGroupItem, Sheet, TextField } from '../../ui';

/** The two grounds a download can save: the aerial, and Topo's paper with its shading. */
const SAVED_BASEMAPS = ['aerial', 'topo'] as const;
type LayerChoice = (typeof SAVED_BASEMAPS)[number] | 'both';

/** Each ground's cached services (the catalog's `basemapServices`; exports are never saved). */
const servicesOf = (id: (typeof SAVED_BASEMAPS)[number]): TileServiceId[] =>
  basemapServices(BASEMAP_LAYERS[id]).filter((service) => TILE_SERVICES[service].kind === 'cached');

const LAYER_CHOICES: { id: LayerChoice; label: string; basemaps: TileServiceId[] }[] = [
  ...SAVED_BASEMAPS.map((id) => ({
    id,
    label: BASEMAP_LAYERS[id].label,
    basemaps: servicesOf(id),
  })),
  { id: 'both', label: 'Both', basemaps: [...new Set(SAVED_BASEMAPS.flatMap(servicesOf))] },
];

type Props = {
  visible: boolean;
  /** The area on screen when the user tapped download. */
  bounds: Bounds | null;
  /** The services the map draws now (shared `savedServicesDrawn`): saved too, in the size. */
  overlays?: readonly TileServiceId[];
  onStart: (request: DownloadRequest) => Promise<void>;
  onClose: () => void;
  /** What is being saved (default: the area on screen). */
  intro?: string;
};

const DEFAULT_INTRO =
  'Saves the map you can see now so it works with no signal. Maps come free from USGS. Use Wi-Fi if you can.';

const defaultName = () => `Area saved ${formatShortDate(new Date())}`;

/**
 * The line naming what a download saves beyond the chosen basemaps because the map draws it, else
 * null: "Also saves Aerial, which is on."
 */
export function overlaysNote(
  services: readonly TileServiceId[],
  basemaps: readonly TileServiceId[],
): string | null {
  const labels = services
    .filter((id) => !basemaps.includes(id))
    .map((id) => TILE_SERVICES[id].label);
  if (!labels.length) return null;
  return `Also saves ${labels.join(' and ')}, which ${labels.length === 1 ? 'is' : 'are'} on.`;
}

/** The sheet's title, and the map's way to it from "Not saved for no-signal use". */
export const DOWNLOAD_THIS_AREA = 'Download this area';

/** "Download the map for this area": choose layers and detail, see the size, start. */
export function DownloadAreaSheet({ visible, intro = DEFAULT_INTRO, ...props }: Props) {
  const styles = useStyles();
  const area = useDownloadArea(props);
  const { busy, chosen } = area;
  return (
    <Sheet visible={visible} title={DOWNLOAD_THIS_AREA} onClose={props.onClose}>
      <Text style={styles.body}>{intro}</Text>

      <Text accessibilityRole="header" style={styles.heading}>
        Layers
      </Text>
      <RadioGroup value={area.layer} onValueChange={area.setLayer}>
        {LAYER_CHOICES.map((choice) => (
          <RadioGroupItem key={choice.id} value={choice.id} label={choice.label} />
        ))}
      </RadioGroup>
      {area.note ? <Text style={styles.caption}>{area.note}</Text> : null}

      <DetailChoices area={area} />

      <TextField
        label="Name this area (optional)"
        value={area.name}
        onChangeText={area.setName}
        maxLength={40}
      />

      <Button
        variant="default"
        size="lg"
        icon={Download}
        label={busy ? 'Starting download…' : 'Download'}
        detail={chosen && !chosen.tooBig ? `About ${formatBytes(chosen.bytes)}` : undefined}
        loading={busy}
        disabled={!busy && !area.canStart}
        onPress={() => void area.start()}
      />
      {area.refused ? (
        <LiveText accessibilityRole="alert" style={styles.refused}>
          {area.refused}
        </LiveText>
      ) : null}
    </Sheet>
  );
}

/** What the sheet has chosen: the layers (both, at first), the detail (the most) and a name. */
function useDownloadChoices() {
  const [layer, setLayer] = useState<LayerChoice>('both');
  const [levelId, setLevelId] = useState(DETAIL_LEVELS[DETAIL_LEVELS.length - 1]!.id);
  const [name, setName] = useState('');
  return { layer, setLayer, levelId, setLevelId, name, setName };
}

/** The sheet's choices, each detail level's size, and Download. */
function useDownloadArea({ bounds, overlays = [], onStart, onClose }: Omit<Props, 'visible'>) {
  const choices = useDownloadChoices();
  const { layer, levelId, name } = choices;
  const [busy, setBusy] = useState(false);
  // Why the last Download was refused (no room on the phone), until the next try.
  const [refused, setRefused] = useState<string | null>(null);

  const basemaps = LAYER_CHOICES.find((c) => c.id === layer)!.basemaps;
  const saved = downloadServices({ basemaps, overlays });
  const estimates = bounds
    ? DETAIL_LEVELS.map((level) => ({ level, ...estimateForLayers(bounds, level, saved) }))
    : [];
  const chosen = estimates.find((e) => e.level.id === levelId);
  const canStart = !!bounds && !!chosen && !chosen.tooBig && !busy;

  const start = async () => {
    if (!bounds || !chosen) return;
    setBusy(true);
    setRefused(null);
    try {
      await onStart({
        name: name.trim() || defaultName(),
        bounds,
        level: chosen.level,
        basemaps,
        ...(overlays.length ? { overlays } : {}),
      });
      onClose();
    } catch (error) {
      if (!(error instanceof NotEnoughSpaceError)) throw error;
      setRefused(error.message);
    } finally {
      setBusy(false);
    }
  };
  const note = overlaysNote(saved, basemaps);
  return { ...choices, busy, refused, estimates, note, chosen, canStart, start };
}

/** Detail: each level with its size (or too big), and the limit per layer. */
function DetailChoices({ area }: { area: ReturnType<typeof useDownloadArea> }) {
  const styles = useStyles();
  return (
    <>
      <Text accessibilityRole="header" style={styles.heading}>
        Detail
      </Text>
      <RadioGroup value={area.levelId} onValueChange={area.setLevelId}>
        {area.estimates.map(({ level, bytes, tooBig }) => (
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
    </>
  );
}

const useStyles = makeUiStyles((ui) => ({
  heading: { ...uiText('sectionHead'), color: ui.colors['muted-foreground'] },
  body: { ...uiText('body'), color: ui.colors['muted-foreground'] },
  caption: { ...uiText('small'), color: ui.colors['muted-foreground'] },
  refused: { ...uiText('body'), color: ui.colors.foreground },
}));
