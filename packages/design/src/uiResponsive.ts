// A size on desktop and on touch (ui.ts), and its shorthands. Internal: ui.ts publishes the type.

/** A size in px on desktop (>= 1024 with a fine pointer) and on touch (the app; phones, tablets). */
export interface Responsive {
  readonly desktop: number;
  readonly touch: number;
}

export const both = (px: number): Responsive => ({ desktop: px, touch: px });
export const r = (desktop: number, touch: number): Responsive => ({ desktop, touch });
