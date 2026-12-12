import { MAP_STYLE_ATTRIBUTE, type ThemeName } from '@huntclub/design';
import {
  chooseMapStyle,
  mapStyleThumb,
  mapStyleIdOf,
  type MapStyleEntry,
  type BasemapRow,
  MAP_LAYER_GROUP_LABELS,
  type LayerChoices,
} from '@huntclub/shared';
import { cn } from '@huntclub/ui/lib/utils';
import { BASEMAP_THUMBS } from './basemapThumbs';
import { MAP_SLOTS } from './slots';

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

/**
 * A style's picture: a still render of it in `theme` (the shared `mapStyleThumb`, drawn by
 * scripts/basemap-thumbs.ts), bundled so it shows with no signal.
 */
function StyleThumb(props: { style: MapStyleEntry; theme: ThemeName }) {
  const src = BASEMAP_THUMBS[mapStyleThumb(props.style, props.theme)];
  return src ? <img src={src} alt="" className="block size-full object-cover" /> : null;
}

interface BasemapPickerProps {
  /** The radios' group name (the panel's own id). */
  name: string;
  basemaps: readonly BasemapRow[];
  choices: LayerChoices;
  onChange: (layers: LayerChoices) => void;
  theme: ThemeName;
}

/**
 * The Basemap group: the styles' thumbnails as radios named `name` (the selected one ringed in
 * `primary`, its focus apart from that ring: BASEMAP_FOCUS), three to a row.
 */
export function BasemapPicker(props: BasemapPickerProps) {
  return (
    <fieldset className="m-0 grid gap-2 border-0 p-0">
      <legend className="mb-2 p-0 text-label text-muted-foreground">
        {MAP_LAYER_GROUP_LABELS.basemap}
      </legend>
      {/* Three to a row, each column a thumbnail's width at most (BASEMAP_GRID), so the row
          always fits the popover and the phone's sheet; more choices wrap to a new row. */}
      <div data-slot={MAP_SLOTS.basemapGrid} className={BASEMAP_GRID}>
        {props.basemaps.map(({ style, selected }) => (
          <label
            key={style.id}
            className="grid min-w-0 cursor-pointer content-start justify-items-start gap-1.5 text-small font-medium text-muted-foreground has-checked:text-foreground"
          >
            <input
              type="radio"
              name={props.name}
              value={style.id}
              checked={selected}
              aria-label={style.label}
              onChange={() => props.onChange(chooseMapStyle(props.choices, style.id))}
              className="peer sr-only"
            />
            <span
              data-slot={MAP_SLOTS.basemapThumb}
              // Behind its picture while it loads: the ground of the style it shows.
              {...{
                [MAP_STYLE_ATTRIBUTE]: mapStyleIdOf(
                  chooseMapStyle(props.choices, style.id),
                  props.theme,
                ),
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
  );
}
