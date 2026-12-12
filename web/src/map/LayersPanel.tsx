import { type ThemeName } from '@huntclub/design';
import {
  type OverlayRow,
  CLUB_MAP_LAYER_CHOICES,
  layerPicker,
  overlaysToMakeRoom,
  OVERLAY_LIMIT,
  resetLayerChoices,
  setOverlayOpacity,
  swapOverlay,
  switchOverlay,
  type LayerChoices,
  type MapLayer,
  type OverlayId,
  type DrawnOverlayId,
  type Basemap,
  type TileServiceId,
} from '@huntclub/shared';
import { Button } from '@huntclub/ui/components/button';
import { RotateCcw } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { useTileHost } from '@huntclub/shared/useTileHost';
import { LayerRow } from './LayerRow';
import { LayerInfo, MakeRoom } from './LayerPages';
import { MapData } from './MapData';
import { BasemapPicker } from './BasemapPicker';

/** The button that puts the catalog's defaults back. */
export const RESET_LAYERS = 'Reset to default';

/** What the Layers panel works with: the choices, where the map is, and what is saved. */
export interface LayersProps {
  layers: LayerChoices;
  onLayersChange: (layers: LayerChoices) => void;
  /** Offer the basemaps (a map drawing live tiles of its own choice). */
  pickBasemap: boolean;
  /** The basemaps (and, one day, the cached overlays) the club's packs hold: their badge reads Offline. */
  savedBasemaps: readonly TileServiceId[];
  /** The basemap of the club's pack drawn under the layers, credited under Map data. */
  pack: Basemap | undefined;
  /**
   * The theme the thumbnails show each style as it draws in (`mapStyleThumb`): the page's, or red
   * light's on its own surfaces (`surfacePictureTheme`).
   */
  theme: ThemeName;
  onFit?: (() => void) | undefined;
  /** Puts an overlay's legend chip back on the map (its row's Legend button) and closes Layers. */
  onShowLegend: (id: OverlayId) => void;
}

/** The Layers panel's state: its page (the list, an Info page, or Make room) and its picker. */
function useLayersPanel(props: LayersProps) {
  const name = useId();
  const [info, setInfo] = useState<MapLayer | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const c = props.layers;
  const set = props.onLayersChange;
  const { missing } = useTileHost();
  const picker = layerPicker(c, {
    surface: 'web',
    saved: (service) => props.savedBasemaps.includes(service),
    missing,
    defaults: CLUB_MAP_LAYER_CHOICES,
  });
  // The overlay waiting to go on while the admin picks one to turn off (OVERLAY_LIMIT).
  const [making, setMaking] = useState<{ on: OverlayId; off: DrawnOverlayId[] } | null>(null);
  const toggle = (id: OverlayId, on: boolean) => {
    const off = on ? overlaysToMakeRoom(c, id, OVERLAY_LIMIT) : [];
    if (off.length) setMaking({ on: id, off });
    else set(switchOverlay(c, id, on));
  };
  /** Focus goes back into the list, once it is drawn again, to what `selector` names. */
  const refocus = (selector: string) =>
    requestAnimationFrame(() => panel.current?.querySelector<HTMLElement>(selector)?.focus());
  return { name, info, setInfo, panel, picker, making, setMaking, toggle, refocus };
}

type LayersPanelState = ReturnType<typeof useLayersPanel>;

/**
 * What Layers holds (docs/research/map-layers-2026-12-05.md "Layer picker spec"), drawn from the
 * shared picker model (`layerPicker`), as the app's Layers sheet is: the Basemap group's 72 x 48
 * real-tile thumbnails (the selected one ringed in `primary`, its focus apart from that ring:
 * BASEMAP_FOCUS, and focus lands on it when Layers opens); Recent chips (the last overlays turned
 * on) and Reset to default, at the top of the overlays; each other group's rows; Fit property; then the Map data line of the layers that are on. Info
 * opens a page with the layer's catalog words.
 */
export function LayersPanel(props: LayersProps) {
  const state = useLayersPanel(props);
  const { info, making, refocus } = state;
  const c = props.layers;
  if (making) {
    const done = () => {
      state.setMaking(null);
      // Focus goes back to the switch that asked.
      refocus(`[data-switch="${making.on}"]`);
    };
    return (
      <MakeRoom
        on={making.on}
        off={making.off}
        onPick={(off) => {
          props.onLayersChange(swapOverlay(c, off, making.on));
          done();
        }}
        onCancel={done}
      />
    );
  }
  if (info) {
    const back = () => {
      state.setInfo(null);
      // Focus goes back to the Info button that opened the page.
      refocus(`[data-info="${info.id}"]`);
    };
    return <LayerInfo layer={info} onBack={back} />;
  }
  return <LayersList props={props} state={state} />;
}

/** Layers' own page: the basemaps, the recent chips, each group's rows, then Map data. */
function LayersList({ props, state }: { props: LayersProps; state: LayersPanelState }) {
  const { name, picker, toggle } = state;
  const c = props.layers;
  const set = props.onLayersChange;
  return (
    <div ref={state.panel} role="group" aria-label="Map layers" className="grid gap-3">
      {props.pickBasemap ? (
        <BasemapPicker
          name={name}
          basemaps={picker.basemaps}
          choices={c}
          onChange={set}
          theme={props.theme}
        />
      ) : null}
      <RecentChips
        recent={picker.recent}
        canReset={picker.canReset}
        onToggle={toggle}
        onReset={() => set(resetLayerChoices(c, CLUB_MAP_LAYER_CHOICES))}
      />
      {picker.groups.map((group) => (
        <section key={group.id} aria-labelledby={`${name}-${group.id}`} className="grid">
          <h3 id={`${name}-${group.id}`} className="m-0 pb-1 text-label text-muted-foreground">
            {group.label}
          </h3>
          {group.rows.map((row) => (
            <LayerRow
              key={row.layer.id}
              row={row}
              onChange={(on) => toggle(row.layer.id, on)}
              onOpacity={(step) => set(setOverlayOpacity(c, row.layer.id, step))}
              onInfo={() => state.setInfo(row.layer)}
              onLegend={() => props.onShowLegend(row.layer.id)}
            />
          ))}
        </section>
      ))}
      <MapData choices={c} pack={props.pack} />
    </div>
  );
}

/** Recent chips (the last overlays turned on) and Reset to default, at the top of the overlays. */
function RecentChips(props: {
  recent: readonly OverlayRow[];
  canReset: boolean;
  onToggle: (id: OverlayId, on: boolean) => void;
  onReset: () => void;
}) {
  if (!props.recent.length && !props.canReset) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {props.recent.map((row) => (
        <Button
          key={row.layer.id}
          variant="outline"
          className="h-12 rounded-full aria-pressed:border-foreground aria-pressed:bg-accent"
          aria-pressed={row.on}
          aria-label={`Recent: ${row.layer.label}`}
          onClick={() => props.onToggle(row.layer.id, !row.on)}
        >
          {row.layer.label}
        </Button>
      ))}
      {props.canReset ? (
        <Button variant="ghost" className="h-12" onClick={props.onReset}>
          <RotateCcw aria-hidden />
          {RESET_LAYERS}
        </Button>
      ) : null}
    </div>
  );
}
