import {
  APP_LABELS,
  OVERLAY_LIMIT,
  layerPicker,
  overlaysToMakeRoom,
  swapOverlay,
  switchOverlay,
  TILE_SERVICES,
  type DrawnOverlayId,
  type LayerChoices,
  type MapLayer,
  type OverlayId,
  type TileServiceId,
  BACK_TO_LAYERS,
} from '@huntclub/shared';
import { useTileHost } from '@huntclub/shared/useTileHost';
import { ChevronLeft } from 'lucide-react-native';
import { useState } from 'react';

import type { LocalClubMapPack } from '../../club/mapPacks';
import { Button, Sheet } from '../../ui';
import { clubPacksFor } from '../clubGround';
import { savedAreasOf, type MapPack } from '../mapPacks';
import { LayerInfoPage, OverlayLimitPage, type MakingRoom } from './layers/LayerPages';
import { LayerPicker } from './layers/LayerPicker';
import { savedSummary } from './layers/layersWords';
import { SavedMapsPage, type MapSaving } from './layers/SavedMapsPage';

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
  /**
   * The club's map packs downloaded here, of every basemap (one per property and basemap): the
   * badges count them all (a pack's extracts draw on any basemap), Saved on this phone lists the
   * chosen basemap's.
   */
  clubPacks?: readonly LocalClubMapPack[];
  progress: Record<string, number>;
  /**
   * The Saved on this phone row and page, where zones are downloaded and deleted (the Map tab).
   * Without them (the club map editor) the badges still read what is saved.
   */
  saving?: MapSaving;
  onClose: () => void;
};

/**
 * Whether a basemap or a cached overlay works offline on this phone: any saved area of it (the
 * shared savedAreasOf, the rule the map's "Not saved for no-signal use" line reads too).
 */
const savedOnPhone =
  (packs: readonly MapPack[], clubPacks?: readonly LocalClubMapPack[]) =>
  (service: TileServiceId): boolean =>
    savedAreasOf(TILE_SERVICES[service].source, packs, clubPacks).length > 0;

/** The shared layer picker model for this phone: what is saved here, and the signal. */
function usePhoneLayerPicker({ visible, choices, hidden, defaults, packs, clubPacks }: Props) {
  const { missing, signal } = useTileHost(visible);
  return layerPicker(choices, {
    surface: 'app',
    saved: savedOnPhone(packs, clubPacks),
    missing,
    signal,
    ...(hidden ? { hidden } : {}),
    ...(defaults ? { defaults } : {}),
  });
}

/** Which page of the sheet is open: Saved on this phone, Info, or picking an overlay to turn off. */
function useLayersPages(openSaved: boolean) {
  const [saved, setSaved] = useState(openSaved);
  // The layer whose Info page is open.
  const [info, setInfo] = useState<MapLayer | null>(null);
  // The overlay waiting to go on while the hunter picks one to turn off (OVERLAY_LIMIT).
  const [making, setMaking] = useState<MakingRoom | null>(null);
  // A new request applies during render (no effect round trip), as MapScreen's panel does.
  const [lastOpenSaved, setLastOpenSaved] = useState(openSaved);
  if (openSaved !== lastOpenSaved) {
    setLastOpenSaved(openSaved);
    setSaved(openSaved);
  }
  const backToLayers = () => {
    setSaved(false);
    setInfo(null);
    setMaking(null);
  };
  return { saved, setSaved, info, setInfo, making, setMaking, backToLayers };
}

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
export function LayersSheet(props: Props) {
  const { visible, openSaved = false, choices, onChoicesChange, packs, clubPacks = [] } = props;
  const { saving, onClose } = props;
  const basemapPacks = clubPacksFor(clubPacks, choices.basemap);
  const pages = useLayersPages(openSaved);
  const picker = usePhoneLayerPicker({ ...props, clubPacks });
  const { making, info, setMaking } = pages;
  const { toggle, turnOff } = overlaySwitches(choices, onChoicesChange, setMaking);
  const close = () => {
    pages.backToLayers();
    onClose();
  };
  const back = (
    <Button
      variant="ghost"
      size="icon-sm"
      icon={ChevronLeft}
      label={BACK_TO_LAYERS}
      onPress={pages.backToLayers}
    />
  );
  const page = { visible, onClose: close, back };
  if (pages.saved && saving) {
    const saved = { packs, clubPacks: basemapPacks, progress: props.progress, saving };
    return <SavedMapsPage {...page} {...saved} />;
  }
  if (making) {
    const onTurnOff = (id: DrawnOverlayId) => turnOff(id, making.on);
    const onCancel = () => setMaking(null);
    return <OverlayLimitPage {...page} {...{ making, onTurnOff, onCancel }} />;
  }
  if (info) return <LayerInfoPage {...page} info={info} />;
  const saved = saving
    ? { summary: savedSummary(packs, basemapPacks), onOpen: () => pages.setSaved(true) }
    : null;
  return (
    <Sheet visible={visible} steady title={APP_LABELS.layers} onClose={close}>
      <LayerPicker
        {...{ picker, choices, onChoicesChange, toggle, saved }}
        defaults={props.defaults}
        onShowLegend={props.onShowLegend}
        onInfo={pages.setInfo}
      />
    </Sheet>
  );
}

/**
 * Turning an overlay on past OVERLAY_LIMIT asks which to turn off (`making`); turning one off
 * there puts the waiting one on in its place.
 */
function overlaySwitches(
  choices: LayerChoices,
  onChoicesChange: (choices: LayerChoices) => void,
  setMaking: (making: MakingRoom | null) => void,
) {
  const toggle = (id: OverlayId, on: boolean) => {
    const off = on ? overlaysToMakeRoom(choices, id, OVERLAY_LIMIT) : [];
    if (off.length) setMaking({ on: id, off });
    else onChoicesChange(switchOverlay(choices, id, on));
  };
  const turnOff = (id: DrawnOverlayId, on: OverlayId) => {
    setMaking(null);
    onChoicesChange(swapOverlay(choices, id, on));
  };
  return { toggle, turnOff };
}
