// The legend chips of the layers on (docs/DESIGN.md "Map chrome"; shared `mapLegends`), as the
// app draws them: bottom left over the footer line and its credit (--map-credit-rise: its second
// line and info button), riding it up with a sheet, or beside a side sheet (--map-footer-lift and
// --map-footer-shift), its head on the HUD, its stops 13 px on the map halo. Folded, as it
// first shows, a chip is one line (a 48 px target on touch): its colours as a strip, the layer's name and its note
// ("Not a right to hunt"), so it stays inside the map's chrome budget; a tap opens it. Open, it is
// one HUD card: the name and note (a tap folds it) beside its X (a circle in a 48 px target), then
// its stops: a swatch edged in the map text's colour, and the words, so colour is never the only
// cue (UI review 2026-12-09: the stops floated on the imagery apart from their title).
// Past `--map-chrome-legend-list-height` the stops scroll. No inline styles: a swatch's colour is
// an SVG attribute, every size a `--map-chrome-legend-*` variable.
import { imageryColor, mapChrome, type MapPicture } from '@huntclub/design';
import {
  LEGEND_WORDS,
  legendToggleHint,
  type LegendChip,
  type LegendStop,
  type OverlayId,
} from '@huntclub/shared';
import { hudSurface } from '@huntclub/ui/lib/styles';
import { cn } from '@huntclub/ui/lib/utils';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { useId } from 'react';
import { haloHtmlText, haloSwatch, mapFade } from './classes';
import { MAP_SLOTS } from './slots';

const { swatch: SWATCH, strip: STRIP } = mapChrome.legend;

/**
 * The legend's head (the folded line, and the opened legend's name and note): one line tall on
 * the HUD (`mapChrome.legend.head`), so "Not a right to hunt" reads over every basemap in both
 * themes, not left to a halo (a button drops the inherited text-shadow); on touch its hit area is
 * 48 (`hit`).
 */
const legendLine =
  'hit relative flex min-h-(--map-chrome-legend-line) cursor-pointer items-center gap-2 rounded-md px-(--map-chrome-legend-head-pad) py-0 text-left text-foreground [text-shadow:none] outline-none focus-visible:outline-2 focus-visible:outline-ring';
export const legendHead = cn(legendLine, hudSurface);

/**
 * The opened legend: one HUD card holding its head (name and note), its X and every stop, so the
 * rows never float on the imagery apart from their title (UI review 2026-12-09).
 */
export const legendCard = cn('rounded-lg p-1 pb-2 text-foreground [text-shadow:none]', hudSurface);

interface LegendActions {
  /** The map style's picture: the swatches show each class as the map draws it (`imageryColor`). */
  picture: MapPicture;
  onToggle: (id: OverlayId) => void;
  onHide: (id: OverlayId) => void;
}

export function MapLegend(props: LegendActions & { legends: readonly LegendChip[] }) {
  const id = useId();
  return (
    <div
      data-slot={MAP_SLOTS.legend}
      className={cn(
        mapFade,
        'absolute bottom-[calc(var(--map-chrome-legend-bottom)+var(--map-credit-rise,0px)+var(--map-footer-lift,0px))] left-[calc(var(--map-chrome-inset)+var(--map-footer-shift,0px))] z-2 grid max-w-[calc(100%-2*var(--map-chrome-inset))] justify-items-start gap-2 transition-[opacity,visibility,bottom,left] in-data-sheet-dragging:transition-none',
      )}
    >
      {props.legends.map((layer) => (
        <LegendEntry
          key={layer.id}
          layer={layer}
          idBase={`${id}-${layer.id}`}
          picture={props.picture}
          onToggle={props.onToggle}
          onHide={props.onHide}
        />
      ))}
    </div>
  );
}

/** One layer's legend: folded to its line, or open as a card (`layer.open`). */
function LegendEntry(props: LegendActions & { layer: LegendChip; idBase: string }) {
  const { layer, idBase } = props;
  return (
    <section
      data-legend={layer.id}
      data-open={layer.open || undefined}
      aria-labelledby={idBase}
      className={cn(
        'grid max-w-full gap-1 text-small',
        layer.open ? cn('w-(--map-chrome-legend-width)', legendCard) : haloHtmlText,
      )}
    >
      <span id={`${idBase}-hint`} hidden>
        {legendToggleHint(layer)}
      </span>
      {layer.open ? <OpenLegend {...props} /> : <FoldedLegend {...props} />}
    </section>
  );
}

/** The opened legend's head (a tap folds it) beside its X, then its stops. */
function OpenLegend(props: LegendActions & { layer: LegendChip; idBase: string }) {
  const { layer, idBase } = props;
  return (
    <>
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-expanded
          aria-describedby={`${idBase}-hint`}
          onClick={() => props.onToggle(layer.id)}
          className={cn(legendLine, 'min-w-0 flex-1')}
        >
          <span className="grid min-w-0 flex-1">
            <span id={idBase} className="font-semibold">
              {layer.label}
            </span>
            {layer.legend.note ? <span className="font-medium">{layer.legend.note}</span> : null}
          </span>
          <ChevronDown aria-hidden className="size-4 shrink-0" />
        </button>
        <button
          type="button"
          aria-label={LEGEND_WORDS.hide(layer.label)}
          onClick={() => props.onHide(layer.id)}
          className="group/x grid size-12 shrink-0 cursor-pointer place-items-center border-0 bg-transparent p-0 outline-none"
        >
          <span className="grid size-(--map-chrome-legend-dismiss) place-items-center rounded-full text-foreground group-hover/x:bg-accent group-focus-visible/x:outline-2 group-focus-visible/x:outline-ring">
            <X aria-hidden className="size-4" />
          </span>
        </button>
      </div>
      <ul className="m-0 grid max-h-(--map-chrome-legend-list-height) list-none gap-1 overflow-y-auto overscroll-contain px-(--map-chrome-legend-head-pad) py-0 touch-pan-y!">
        {layer.legend.stops.map((stop) => (
          <li key={stop.label} className="flex items-center gap-2 font-medium">
            <Swatches
              stops={[stop]}
              picture={props.picture}
              size={SWATCH}
              className="size-(--map-chrome-legend-swatch)"
            />
            {stop.label}
          </li>
        ))}
      </ul>
    </>
  );
}

/** The folded line: the colours as a strip, the layer's name and its note (a tap opens it). */
function FoldedLegend(props: LegendActions & { layer: LegendChip; idBase: string }) {
  const { layer, idBase } = props;
  return (
    <button
      type="button"
      aria-expanded={false}
      aria-describedby={`${idBase}-hint`}
      onClick={() => props.onToggle(layer.id)}
      className={cn(legendHead, 'max-w-full')}
    >
      <Swatches
        stops={layer.legend.stops}
        picture={props.picture}
        size={STRIP}
        className="h-(--map-chrome-legend-strip)"
      />
      <span id={idBase} className="shrink-0 font-semibold">
        {layer.label}
      </span>
      {layer.legend.note ? <span className="min-w-0 font-medium">{layer.legend.note}</span> : null}
      <ChevronUp aria-hidden className="size-4 shrink-0" />
    </button>
  );
}

/**
 * Stops' colours as `size` px squares in a row, edged in the map style's ink (`--map-style-text`): one beside its
 * words when open, the whole strip on the folded line. The colours are the layer's tokens (map
 * data, not theme colours), drawn as the map draws them in its style's picture (red light greys
 * and dims them under its veil, `imageryColor`, as the app's), set as SVG attributes.
 */
function Swatches(props: {
  stops: readonly LegendStop[];
  picture: MapPicture;
  size: number;
  className: string;
}) {
  const { size, stops } = props;
  const width = size * stops.length;
  return (
    <svg
      aria-hidden="true"
      className={cn('shrink-0 overflow-visible', haloSwatch, props.className)}
      viewBox={`0 0 ${width} ${size}`}
      width={width}
      height={size}
    >
      {stops.map((stop, i) => (
        <rect
          key={stop.label}
          x={i * size}
          y={0}
          width={size}
          height={size}
          fill={imageryColor(stop.color, props.picture)}
        />
      ))}
      <rect
        x={1}
        y={1}
        width={width - 2}
        height={size - 2}
        fill="none"
        strokeWidth={2}
        className="stroke-(--map-style-text)"
      />
    </svg>
  );
}
