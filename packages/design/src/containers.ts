/**
 * The web's container widths (Tailwind's `max-w-<name>` and `w-<name>`, web admin, site and UI
 * kit): one set, each with a job, in place of one-off widths. Tailwind's own container scale is
 * cleared (ui.ts uiThemeCss), so only these can be used. Measures are in characters: a line of
 * text stays readable whatever its size.
 */
export const uiContainer = {
  /** A tag, a short name or a short note in a row (truncates past it): 220 px. */
  tag: '13.75rem',
  /** A tooltip, a filter field: 320 px. */
  hint: '20rem',
  /** A map panel (Layers), sized to its rows: 360 px. */
  panel: '22.5rem',
  /** A phone's capture, an empty state's words, the sign-in form: 384 px. */
  phone: '24rem',
  /** A form card, a toast, a dialog's default: 440 px. */
  form: '27.5rem',
  /** A dialog with a form; the site hero's lede: 480 px. */
  dialog: '30rem',
  /** A settings column, the sign-in side, a sheet: 576 px. */
  column: '36rem',
  /** A section's heading and its line, the hero's words: 640 px. */
  section: '40rem',
  /** A page's head: 768 px. */
  head: '48rem',
  /** A list or table read whole (plans, questions, a comparison): 880 px. */
  table: '55rem',
  /** A wide figure (the clubhouse board): 1024 px. */
  wide: '64rem',
  /** The content column: 1152 px. */
  page: '72rem',
  /** A fact's value, a short line of text: 40 characters. */
  fact: '40ch',
  /** A lede, a description, a hint: 60 characters. */
  measure: '60ch',
  /** A document or long answer: 68 characters. */
  prose: '68ch',
} as const;
export type UiContainer = keyof typeof uiContainer;
