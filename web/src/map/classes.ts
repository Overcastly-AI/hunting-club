// Class fragments the club map's parts share (redesign spec 2, 6.4, 6.5): one source each, theme
// tokens only. Sizes come from the shared spec as CSS variables (`--map-chrome-*`, mapChrome in
// @huntclub/design) or from the UI kit's control sizes (`h-pill`, `size-control-icon`).
import { hudSurface } from '@huntclub/ui/lib/styles';
import { cn } from '@huntclub/ui/lib/utils';
import { formError } from '../components/formText';

/** The map's box: the plain ground under the picture (the same in both themes, like the imagery). */
export const mapBox = 'group/map relative isolate overflow-hidden bg-(color:--color-map-ground)';

/**
 * Map text over the imagery (redesign spec 2, map label): the plate's halo stroked behind the
 * fill (`paint-order`), `mapChrome.labels.text.halo` px each way.
 */
export const haloText =
  'fill-foreground stroke-map-halo [paint-order:stroke] [stroke-linejoin:round] [stroke-width:calc(2*var(--map-chrome-label-halo))]';

/**
 * Map text that is HTML (a legend's words, which wrap), on the same halo as `haloText`: the plate's
 * colour blurred `mapChrome.labels.text.halo` px around the foreground ink, laid three deep so it
 * reads over any imagery, as the app's map text does. The halo is the theme's `--map-halo` itself:
 * the older global `--color-map-halo` (the app's fixed dark halo) shadows Tailwind's of that name,
 * and drew daylight's dark words on a dark halo.
 */
export const haloHtmlText =
  'text-foreground [text-shadow:0_0_var(--map-chrome-label-halo)_var(--map-halo),0_0_var(--map-chrome-label-halo)_var(--map-halo),0_0_var(--map-chrome-label-halo)_var(--map-halo)]';

/** A legend swatch's halo: the same themed halo, around the square. */
export const haloSwatch = 'drop-shadow-[0_0_var(--map-chrome-label-halo)_var(--map-halo)]';

/**
 * Chrome that is fully gone while the map moves (`data-moving` on the map) or under a full sheet
 * (`data-covered`), not dimmed: hidden once faded, so nothing faded takes a tap. It comes back
 * once the map is still (mapChrome.autoHide); instant under reduced motion (the variable is 0).
 */
export const mapFade = cn(
  'transition-[opacity,visibility] duration-(--map-chrome-fade) ease-out',
  'group-data-[moving]/map:invisible group-data-[moving]/map:pointer-events-none group-data-[moving]/map:opacity-0',
  'group-data-[covered]/map:invisible group-data-[covered]/map:pointer-events-none group-data-[covered]/map:opacity-0',
);

/** A HUD object at the map's top left, `--map-chrome-inset` in (and beside a side sheet that reaches it). */
export const topLeft =
  'absolute top-(--map-chrome-inset) left-[calc(var(--map-chrome-inset)+var(--map-pill-shift,0px))] z-2';

/** The top pill's surface: the HUD, round, 36 tall on desktop and 40 on touch, tabular. */
export const pillSurface = cn(
  'inline-flex h-pill items-center gap-2 rounded-full px-3 text-pill text-foreground tabular-nums touch:px-3.5',
  hudSurface,
);

/** A section of the side panel or the sheet's body: 16 padding, a hairline under it. */
export const panelSection = 'border-b border-border p-4 last:border-b-0';

/** A section's header (redesign spec 2: 13/500, muted), 32 tall with its count or action. */
export const sectionHead =
  'flex min-h-8 items-center justify-between gap-2 text-section-head text-muted-foreground';

/** An editor's panel in the sheet or side panel: how to draw, the fields, what is still needed. */
export const drawPanel = 'grid gap-3 border-b border-border p-4';
/** What is still needed to save, in the editor's panel. */
export const drawNote = 'm-0 text-label';
/** Why a save or delete failed. */
export const drawError = formError;
