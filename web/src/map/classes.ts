// Class fragments the club map's parts share (redesign spec 2, 6.4, 6.5): one source each, theme
// tokens only. Sizes come from the shared spec as CSS variables (`--map-chrome-*`, mapChrome in
// @huntclub/design) or from the UI kit's control sizes (`h-pill`, `size-control-icon`).
import { hudSurface } from '@huntclub/ui/lib/styles';
import { cn } from '@huntclub/ui/lib/utils';

/**
 * The map's keyboard focus ring, drawn over everything on the ground (the picture and the marks
 * would cover an outline): 2 px of `--ring` inset, with 2 px of `--background` inside it, so it
 * reads on any imagery, aerial or topo, in either theme (UI review 2026-12-17: the ring alone
 * was lost on the aerial). Keyboard focus only.
 */
export const groundFocusRing =
  "outline-none after:pointer-events-none after:absolute after:inset-0 after:z-20 after:content-[''] focus-visible:after:shadow-[inset_0_0_0_2px_var(--color-ring),inset_0_0_0_4px_var(--color-background)]";

/**
 * The map's box: the plain ground under the picture, in the drawn style's own background
 * (`--map-style-ground` under MAP_STYLE_ATTRIBUTE), so the box never shows another colour before
 * the tiles arrive (UI review 2026-12-09). Its words take the ink of the theme it sets for the
 * surfaces over it (`data-theme`, design `surfaceTheme`), not the page's they would inherit.
 */
export const mapBox =
  'group/map relative isolate overflow-hidden bg-(--map-style-ground) text-foreground';

/**
 * My club's view (redesign spec 6.4): the map edge to edge under its bottom sheet, or beside the
 * 360 px side panel on a desktop, the shell's view tall. Its loading placeholder takes the same
 * frame (Loading's `club`), so a cold load never jumps (UI review 2026-12-09).
 */
export const clubViewGrid =
  'relative isolate grid h-(--shell-view-height) overflow-hidden lg:grid-cols-[minmax(0,1fr)_360px]';

/** My club's map in that frame: the whole view under the sheet, the left pane beside the panel. */
export const clubMapPlace = 'absolute inset-0 lg:relative lg:inset-auto lg:min-h-0';

/**
 * My club's side panel on a desktop, beside the map: in the surfaces' theme (its `data-theme`), so
 * its own words take that theme's ink, not the page's they would inherit.
 */
export const clubPanel =
  'flex min-h-0 flex-col overflow-y-auto overscroll-contain border-l border-border bg-background text-foreground';

/**
 * The bottom sheet's frame (MapSheet, and the loading placeholder's): `card`, radius 12 at the
 * top, the HUD's edge; on a phone on its side the side sheet docked bottom left.
 */
export const sheetFrame = cn(
  'absolute inset-x-0 bottom-0 z-3 flex flex-col overflow-hidden rounded-t-xl border-hud-border bg-card text-card-foreground shadow-sheet',
  // The HUD's top edge, drawn over the sheet and taking no room (a border took 1 px of the peek,
  // and its clip cut the 48 px row's last pixel: UAT 2026-12-09), never taking a tap.
  "before:pointer-events-none before:absolute before:inset-x-0 before:top-0 before:z-1 before:h-px before:bg-hud-border before:content-['']",
  'short:right-auto short:w-[min(var(--map-chrome-sheet-side-width),100%)] short:rounded-tl-none short:border-r',
);

/**
 * The sheet's handle row: the 48 px handle zone with its summary, a chip (its 48 px hit area
 * whole inside the row) and Show more (the kit's touch floor). pt-2: the peek's 56 holds the 48 px row under the grabber.
 */
export const sheetHandle =
  'relative flex min-h-(--map-chrome-sheet-handle) flex-none items-center gap-2 pt-2 pr-2 pl-4 short:py-0';

/** The sheet's 36 x 4 grabber, centred at the top of its handle row. */
export const sheetGrabber =
  'absolute top-(--map-chrome-grabber-top) left-1/2 h-(--map-chrome-grabber-height) w-(--map-chrome-grabber-width) -translate-x-1/2 rounded-full bg-input short:top-1';

/** A halo stroked behind an SVG word's fill (`paint-order`), `mapChrome.labels.text.halo` px each way. */
const haloStroke =
  '[paint-order:stroke] [stroke-linejoin:round] [stroke-width:calc(2*var(--map-chrome-label-halo))]';

/** An HTML word's halo: `--halo` blurred `mapChrome.labels.text.halo` px round it, three deep. */
const haloShadow =
  '[text-shadow:0_0_var(--map-chrome-label-halo)_var(--halo),0_0_var(--map-chrome-label-halo)_var(--halo),0_0_var(--map-chrome-label-halo)_var(--halo)]';

/**
 * Words drawn on the map (redesign spec 2, map label: stand, zone and property names, the footer
 * line): the map style's picture's ink over its halo (`--map-style-text` on `--map-style-halo`,
 * design css.ts MAP_STYLE_PICTURE_VARIABLES), never the page's theme, so Night Scout's and Red
 * light's names are light on dark (in its reds) on a daylight page too, as the app draws them (UI
 * Director's reviews, 2026-12-11).
 */
export const haloText = cn('fill-(--map-style-text) stroke-(--map-style-halo)', haloStroke);

/**
 * Map words that are HTML (a legend's, which wrap; the credit's "©"), on the same halo as
 * `haloText`: the style's halo blurred `mapChrome.labels.text.halo` px around its ink, laid three
 * deep so it reads over any imagery, as the app's map text does.
 */
export const haloHtmlText = cn(
  'text-(--map-style-text) [--halo:var(--map-style-halo)]',
  haloShadow,
);

/** A legend swatch's halo: the same halo, around the square. */
export const haloSwatch = 'drop-shadow-[0_0_var(--map-chrome-label-halo)_var(--map-style-halo)]';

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
