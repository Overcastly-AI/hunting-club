import { MAP_STYLE_ATTRIBUTE, type ThemeName } from '@huntclub/design';
import {
  chooseMapStyle,
  mapStyleThumb,
  mapStyleIdOf,
  type MapStyleEntry,
  CLUB_MAP_LAYER_CHOICES,
  layerPicker,
  MAP_LAYER_GROUP_LABELS,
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
import { cn } from '@huntclub/ui/lib/utils';
import { RotateCcw } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { useTileHost } from '@huntclub/shared/useTileHost';
import { BASEMAP_THUMBS } from './basemapThumbs';
import { MAP_SLOTS } from './slots';
import { LayerRow } from './LayerRow';
import { LayerInfo, MakeRoom } from './LayerPages';
import { MapData } from './MapData';

/**
 * Keyboard focus on a basemap thumbnail: a 2 px `--foreground` outline outside the selected
 * ring's room (2 offset + 2 ring), not the orange `--ring`, which beside the `--primary` ring
 * would read as a second selection (UAT 2026-12-04).
 */
export const BASEMAP_FOCUS =
  'peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-foreground';

/**
 * The basemap thumbnails' grid: three equal columns that shrink with the popover or the sheet
 * (never wider than it, so nothing clips at 1280: UI Director, 2026-12-06), each thumbnail the
 * shared `basemapThumb` width at most (96 x 64, as the app's), a gap for the selected ring.
 */
export const BASEMAP_GRID = 'grid grid-cols-3 gap-x-3 gap-y-3 p-1';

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

/**
 * A style's picture: a still render of it in `theme` (the shared `mapStyleThumb`, drawn by
 * scripts/basemap-thumbs.ts), bundled so it shows with no signal.
 */
function StyleThumb(props: { style: MapStyleEntry; theme: ThemeName }) {
  const src = BASEMAP_THUMBS[mapStyleThumb(props.style, props.theme)];
  return src ? <img src={src} alt="" className="block size-full object-cover" /> : null;
}

/**
 * What Layers holds (docs/research/map-layers-2026-12-05.md "Layer picker spec"), drawn from the
 * shared picker model (`layerPicker`), as the app's Layers sheet is: the Basemap group's 72 x 48
 * real-tile thumbnails (the selected one ringed in `primary`, its focus apart from that ring:
 * BASEMAP_FOCUS, and focus lands on it when Layers opens); Recent chips (the last overlays turned
 * on) and Reset to default, at the top of the overlays; each other group's rows; Fit property; then the Map data line of the layers that are on. Info
 * opens a page with the layer's catalog words.
 */
export function LayersPanel(props: LayersProps) {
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
  if (making) {
    const done = () => {
      setMaking(null);
      // Focus goes back to the switch that asked.
      requestAnimationFrame(() =>
        panel.current?.querySelector<HTMLElement>(`[data-switch="${making.on}"]`)?.focus(),
      );
    };
    return (
      <MakeRoom
        on={making.on}
        off={making.off}
        onPick={(off) => {
          set(swapOverlay(c, off, making.on));
          done();
        }}
        onCancel={done}
      />
    );
  }
  if (info) {
    return (
      <LayerInfo
        layer={info}
        onBack={() => {
          setInfo(null);
          // Focus goes back to the Info button that opened the page.
          requestAnimationFrame(() =>
            panel.current?.querySelector<HTMLElement>(`[data-info="${info.id}"]`)?.focus(),
          );
        }}
      />
    );
  }
  return (
    <div ref={panel} role="group" aria-label="Map layers" className="grid gap-3">
      {props.pickBasemap ? (
        <fieldset className="m-0 grid gap-2 border-0 p-0">
          <legend className="mb-2 p-0 text-label text-muted-foreground">
            {MAP_LAYER_GROUP_LABELS.basemap}
          </legend>
          {/* Three to a row, each column a thumbnail's width at most (BASEMAP_GRID), so the row
              always fits the popover and the phone's sheet; more choices wrap to a new row. */}
          <div data-slot={MAP_SLOTS.basemapGrid} className={BASEMAP_GRID}>
            {picker.basemaps.map(({ style, selected }) => (
              <label
                key={style.id}
                className="grid min-w-0 cursor-pointer content-start justify-items-start gap-1.5 text-small font-medium text-muted-foreground has-checked:text-foreground"
              >
                <input
                  type="radio"
                  name={name}
                  value={style.id}
                  checked={selected}
                  aria-label={style.label}
                  onChange={() => set(chooseMapStyle(c, style.id))}
                  className="peer sr-only"
                />
                <span
                  data-slot={MAP_SLOTS.basemapThumb}
                  // Behind its picture while it loads: the ground of the style it shows.
                  {...{
                    [MAP_STYLE_ATTRIBUTE]: mapStyleIdOf(chooseMapStyle(c, style.id), props.theme),
                  }}
                  className={cn(
                    'block aspect-3/2 w-full max-w-basemap-thumb-width overflow-hidden rounded-md border border-border bg-(--map-style-ground) peer-checked:ring-2 peer-checked:ring-primary peer-checked:ring-offset-2 peer-checked:ring-offset-popover',
                    BASEMAP_FOCUS,
                  )}
                >
                  <StyleThumb style={style} theme={props.theme} />
                </span>
                {style.label}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
      {picker.recent.length || picker.canReset ? (
        <div className="flex flex-wrap items-center gap-2">
          {picker.recent.map((row) => (
            <Button
              key={row.layer.id}
              variant="outline"
              className="h-12 rounded-full aria-pressed:border-foreground aria-pressed:bg-accent"
              aria-pressed={row.on}
              aria-label={`Recent: ${row.layer.label}`}
              onClick={() => toggle(row.layer.id, !row.on)}
            >
              {row.layer.label}
            </Button>
          ))}
          {picker.canReset ? (
            <Button
              variant="ghost"
              className="h-12"
              onClick={() => set(resetLayerChoices(c, CLUB_MAP_LAYER_CHOICES))}
            >
              <RotateCcw aria-hidden />
              {RESET_LAYERS}
            </Button>
          ) : null}
        </div>
      ) : null}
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
              onInfo={() => setInfo(row.layer)}
              onLegend={() => props.onShowLegend(row.layer.id)}
            />
          ))}
        </section>
      ))}
      <MapData choices={c} pack={props.pack} />
    </div>
  );
}
