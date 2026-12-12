/**
 * The phone header's menu: a ghost icon button that opens the site links in the kit's Sheet,
 * a native <dialog> opened with showModal() (packages/ui lib/modal.tsx: no injected styles under
 * the strict CSP, the page behind inert and not scrolling). Shared by the header (Header.tsx
 * and MenuSheet.tsx render the hooks) and the self-hosted script (./main.ts); never inline.
 */

/** The sheet's id: the toggle's aria-controls. */
export const MENU_SHEET_ID = 'site-menu';

/** On the toggle button: the media query (the phone header's widths) the menu belongs to. */
export const MENU_TOGGLE_ATTR = 'data-menu-media';

/** The sheet's close button (the kit's SheetContent draws it). */
export const MENU_CLOSE_SELECTOR = '[data-slot="sheet-close"]';

/** The toggle's accessible name. */
export const MENU_LABEL = 'Menu';

/**
 * Wires the toggle: opens the sheet, keeps aria-expanded in step, and closes it on Escape, a
 * tap on the scrim, its close button or a link, and when the window grows past the phone
 * header (where the header shows its own links). Focus goes back to the toggle. Returns `close`.
 */
export function setUpMenu(
  doc: Document,
  media?: (query: string) => MediaQueryList,
): (() => void) | undefined {
  const toggle = doc.querySelector<HTMLButtonElement>(`[${MENU_TOGGLE_ATTR}]`);
  const sheet = doc.getElementById(MENU_SHEET_ID);
  if (!toggle || !sheet || sheet.tagName !== 'DIALOG') return undefined;
  const dialog = sheet as HTMLDialogElement;

  const close = () => {
    if (dialog.open) dialog.close();
  };
  toggle.addEventListener('click', () => {
    if (!dialog.open) dialog.showModal();
    toggle.setAttribute('aria-expanded', 'true');
  });
  dialog.addEventListener('close', () => {
    toggle.setAttribute('aria-expanded', 'false');
    toggle.focus();
  });
  // Escape: close it the same way as every other way out.
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    close();
  });
  dialog.addEventListener('click', (event) => {
    const target = event.target as Element | null;
    // Only a tap on the scrim lands on the <dialog> itself: the sheet's content fills it.
    if (target === dialog || target?.closest(`a, ${MENU_CLOSE_SELECTOR}`)) close();
  });
  const query = toggle.getAttribute(MENU_TOGGLE_ATTR);
  if (query && media) {
    media(query).addEventListener('change', (event) => {
      if (!event.matches) close();
    });
  }
  return close;
}
