// The legend chips of the layers on (docs/DESIGN.md "Map chrome"; shared `mapLegends`), as the
// app draws them: bottom left over the footer line (riding it up with a sheet, or beside a side
// sheet: --map-footer-lift and --map-footer-shift), no box. Each is the layer's name and its note
// ("Not a right to hunt") beside its X (a HUD circle in a 48 px target), then its stops: a swatch
// edged in the map text's colour, and the words, 13 px on the map halo, so colour is never the only
// cue. Past `--map-chrome-legend-list-height` the stops scroll. No inline styles: the swatch's
// colour is an SVG attribute, every size a `--map-chrome-legend-*` variable.
import { mapChrome } from '@huntclub/design';
import { LEGEND_WORDS, type LegendLayer, type OverlayId } from '@huntclub/shared';
import { hudSurface } from '@huntclub/ui/lib/styles';
import { cn } from '@huntclub/ui/lib/utils';
import { X } from 'lucide-react';
import { useId } from 'react';
import { haloHtmlText, mapFade } from './classes';
import { MAP_SLOTS } from './slots';

const SWATCH = mapChrome.legend.swatch;

export function MapLegend(props: {
  legends: readonly LegendLayer[];
  onHide: (id: OverlayId) => void;
}) {
  const id = useId();
  return (
    <div
      data-slot={MAP_SLOTS.legend}
      className={cn(
        mapFade,
        'absolute bottom-[calc(var(--map-chrome-legend-bottom)+var(--map-footer-lift,0px))] left-[calc(var(--map-chrome-inset)+var(--map-footer-shift,0px))] z-2 grid w-(--map-chrome-legend-width) max-w-[calc(100%-2*var(--map-chrome-inset))] gap-2 transition-[opacity,visibility,bottom,left] in-data-sheet-dragging:transition-none',
      )}
    >
      {props.legends.map((layer) => (
        <section
          key={layer.id}
          data-legend={layer.id}
          aria-labelledby={`${id}-${layer.id}`}
          className={cn('grid gap-1 text-small', haloHtmlText)}
        >
          <div className="flex items-center gap-1">
            <div className="grid min-w-0 flex-1">
              <h3 id={`${id}-${layer.id}`} className="m-0 text-small font-semibold">
                {layer.label}
              </h3>
              {layer.legend.note ? <p className="m-0 font-medium">{layer.legend.note}</p> : null}
            </div>
            <button
              type="button"
              aria-label={LEGEND_WORDS.hide(layer.label)}
              onClick={() => props.onHide(layer.id)}
              className="group/x grid size-12 shrink-0 cursor-pointer place-items-center border-0 bg-transparent p-0 outline-none"
            >
              <span
                className={cn(
                  'grid size-(--map-chrome-legend-dismiss) place-items-center rounded-full text-foreground group-hover/x:bg-accent group-focus-visible/x:outline-2 group-focus-visible/x:outline-ring',
                  hudSurface,
                )}
              >
                <X aria-hidden className="size-4" />
              </span>
            </button>
          </div>
          <ul className="m-0 grid max-h-(--map-chrome-legend-list-height) list-none gap-1 overflow-y-auto overscroll-contain p-0 touch-pan-y!">
            {layer.legend.stops.map((stop) => (
              <li key={stop.label} className="flex items-center gap-2 font-medium">
                <svg
                  aria-hidden="true"
                  className="size-(--map-chrome-legend-swatch) shrink-0 overflow-visible drop-shadow-[0_0_var(--map-chrome-label-halo)_var(--color-map-halo)]"
                  viewBox={`0 0 ${SWATCH} ${SWATCH}`}
                >
                  {/* The service's own colour (data, not a theme colour), edged inside the square. */}
                  <rect
                    x={1}
                    y={1}
                    width={SWATCH - 2}
                    height={SWATCH - 2}
                    fill={stop.color}
                    strokeWidth={2}
                    className="stroke-foreground"
                  />
                </svg>
                {stop.label}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
