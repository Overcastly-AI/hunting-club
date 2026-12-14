// Where focus lands when a modal or popover opens.

/**
 * A modal or popover opening focuses its first focusable control in tree order (the dialog
 * focusing steps; Radix's FocusScope). For a radio group that is its first radio, chosen or not,
 * where Tab would reach the chosen one; WebKit then draws that radio's :focus-visible ring on
 * open, after a tap too, so an option not picked looks picked. When focus has landed on an
 * unchosen radio inside `root` whose group has a chosen one, it moves to the chosen one.
 */
export function focusChosenRadio(root: HTMLElement): void {
  const active = root.ownerDocument.activeElement;
  if (
    !(active instanceof HTMLInputElement) ||
    active.type !== 'radio' ||
    active.checked ||
    active.name === '' ||
    !root.contains(active)
  )
    return;
  // Compared by name, not a selector: React's useId names need escaping in one.
  const chosen = [...root.querySelectorAll<HTMLInputElement>('input[type="radio"]:checked')].find(
    (radio) => radio.name === active.name && radio.form === active.form,
  );
  chosen?.focus();
}

/**
 * Marks the element a modal focuses first instead of its first control: a heading (with
 * `tabIndex={-1}`) at the top of a tall sheet, so it opens at its top, not scrolled down to a
 * button near its foot (UAT 2026-12-05: the Club QR sheet opened on Print, past the club's name).
 */
export const INITIAL_FOCUS = 'data-initial-focus';

/** Moves focus to the `INITIAL_FOCUS` element inside `root`, if it has one, and scrolls to its top. */
export function focusInitial(root: HTMLElement): void {
  const target = root.querySelector<HTMLElement>(`[${INITIAL_FOCUS}]`);
  if (!target) return;
  target.focus({ preventScroll: true });
  root.scrollTop = 0;
}

/**
 * Set on a control given focus back after a tap or click closed what it opened (lib/modal), until
 * it loses focus or a key is pressed. `focusVisible: false` asks the browser to draw no focus
 * there, but WebKit (Safari, every iPhone browser) still matches `:focus-visible` (UAT 2026-12-05,
 * iPhone 15), so the focus ring (`focusRing`) and a tooltip on focus (`SHOWN_FOCUS`) also check it.
 */
export const QUIET_FOCUS = 'data-quiet-focus';

/** Focus that shows: `:focus-visible`, except focus given back quietly (`QUIET_FOCUS`). */
export const SHOWN_FOCUS = `:focus-visible:not([${QUIET_FOCUS}])`;

/**
 * Marks `element` quiet (`QUIET_FOCUS`) until it loses focus or a key is pressed: before focus
 * comes back to it, so a focus handler (a tooltip's) already sees it. A modal marks its opener
 * before it closes, as WebKit's <dialog> gives focus back itself on close (shown as
 * `:focus-visible`), before `focusQuietly` does. Returns what clears the mark.
 */
export function markQuiet(element: HTMLElement | SVGElement): () => void {
  const doc = element.ownerDocument;
  const clear = () => {
    element.removeAttribute(QUIET_FOCUS);
    element.removeEventListener('blur', clear);
    doc.removeEventListener('keydown', clear, true);
  };
  element.setAttribute(QUIET_FOCUS, '');
  element.addEventListener('blur', clear);
  doc.addEventListener('keydown', clear, true);
  return clear;
}

/** Focuses `element` quietly (no ring, no tooltip) after a tap or click; see `QUIET_FOCUS`. */
export function focusQuietly(element: HTMLElement | SVGElement): void {
  const clear = markQuiet(element);
  element.focus({ focusVisible: false });
  if (element.ownerDocument.activeElement !== element) clear();
}

/** The documents whose last input is watched (`watchInput`), and whether it was a key press. */
const lastInput = new WeakMap<Document, 'key' | 'pointer'>();

/**
 * Starts watching `doc` for how the person last acted: a key press, or a pointer (mouse, pen or
 * touch). Once per document; capture phase, so a handler that stops the event still counts.
 */
export function watchInput(doc: Document): void {
  if (lastInput.has(doc)) return;
  // Nothing done yet: as a key press (the browsers' own rule for focus with no input before it).
  lastInput.set(doc, 'key');
  doc.addEventListener('keydown', () => lastInput.set(doc, 'key'), true);
  doc.addEventListener('pointerdown', () => lastInput.set(doc, 'pointer'), true);
}

/**
 * Moves focus to `element` when a view arrives (a page's heading after a route change), ringed
 * only for someone on the keyboard: after a click or tap it is given quietly (`focusQuietly`),
 * as WebKit draws `:focus-visible` on a heading focused by script whatever came before
 * (`focusRing` skips quiet focus). Screen readers land on it either way.
 */
export function focusOnArrival(element: HTMLElement | SVGElement): void {
  if (lastInput.get(element.ownerDocument) === 'pointer') focusQuietly(element);
  else element.focus();
}
