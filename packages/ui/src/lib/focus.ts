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
