// Class fragments more than one primitive uses (one source each).

/**
 * The focus ring: 2 px `--ring`, 2 px offset, on :focus-visible only (redesign spec 1.2), and not
 * on focus given back quietly after a tap (`data-quiet-focus`, lib/focus.ts `QUIET_FOCUS`), which
 * WebKit still counts as :focus-visible.
 */
export const focusRing =
  'outline-none not-data-quiet-focus:focus-visible:ring-2 not-data-quiet-focus:focus-visible:ring-ring not-data-quiet-focus:focus-visible:ring-offset-2 not-data-quiet-focus:focus-visible:ring-offset-background';

/** A link in words: foreground text, underlined in muted (never orange; Button's `link` variant). */
export const textLink =
  'underline decoration-muted-foreground underline-offset-4 hover:decoration-foreground';

/** The 48 px touch hit area (the `hit` utility in theme.css) on a control drawn smaller. */
export const touchHit = 'relative hit';

/**
 * A control whose drawn part is smaller than the 48 px tap, as a box that is itself the tap (UI
 * review 2026-12-17: the control measures 48 x 48, not only its `hit` area): transparent, at least
 * 48 either way, the drawn part (a Badge, the map's pill) inside it and ringed from the box's
 * keyboard focus (`tapFocusRing`). The caller takes the growth back in negative margin from the
 * drawn part's size token, so nothing around it moves.
 */
export const tapBox =
  'group/tap relative inline-flex min-h-hit min-w-hit cursor-pointer items-center justify-center outline-none';

/** `focusRing` on a `tapBox`'s drawn part, while the box has keyboard focus. */
export const tapFocusRing =
  'tap-focus:ring-2 tap-focus:ring-ring tap-focus:ring-offset-2 tap-focus:ring-offset-background';

/** A control's 1 px `--input` edge on the page fill (Input, Select, Checkbox, Radio, Switch). */
export const controlEdge = 'border border-input bg-background shadow-xs';

/** Invalid: a destructive edge (the error text says what is wrong; never colour alone). */
export const invalidEdge = 'aria-invalid:border-destructive';

/**
 * The map's HUD (redesign spec 1.4): `--card` at 92% over the imagery, its own 1 px edge,
 * shadow-lg and a 12 px blur. The pill, the icon group, the stand picker and the sample chip.
 */
export const hudSurface = 'border border-hud-border bg-hud shadow-lg backdrop-blur-md';

/** Things that float over the page: popovers, menus, the Select list. */
export const floatingSurface =
  'z-50 rounded-lg border border-border bg-popover text-popover-foreground shadow-md';

/** Enter and exit for floating things (tw-animate-css; instant under reduced motion). */
export const floatingMotion =
  'data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95';

/** An icon inside a control: 16 on desktop, 20 on touch, unless the icon sets its own size. */
export const controlIcon =
  "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-icon";

/** A row in a menu: 32 on desktop, 48 on touch (rows touch but never overlap). */
export const menuRow =
  'relative flex min-h-control-sm touch:min-h-hit cursor-default items-center gap-2 rounded-md px-2 text-label outline-none select-none focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:text-muted-foreground';
