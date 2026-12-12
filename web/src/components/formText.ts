// Words beside a form or a section, one class each (theme tokens only).

/** A muted line of help under a form or a section (60ch at most). */
export const formNote = 'm-0 max-w-measure text-body text-muted-foreground';

/** Why a save or a request failed, under its button (announced with role="alert"). */
export const formError = 'm-0 text-label text-destructive';

/** A form's column: fields 16 apart, as wide as a sentence of help. */
export const formColumn = 'grid max-w-form gap-4';

/** A form's buttons, in one wrapping row. */
export const formActions = 'flex flex-wrap items-center gap-2';
