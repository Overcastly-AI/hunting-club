import { useEffect } from 'react';

/** Asked before a page with changes not saved yet goes (another page, another club). */
export const LEAVE_UNSAVED = 'Leave without saving? Your changes here are not saved yet.';

/** Every form or map editor on screen with changes not saved yet. */
const unsaved = new Set<symbol>();

/**
 * Whether it is fine to leave what is on screen: nothing is unsaved, or the admin says to leave
 * anyway. The club switcher asks it before a switch (which mounts the page afresh).
 */
export function confirmLeave(): boolean {
  return unsaved.size === 0 || window.confirm(LEAVE_UNSAVED);
}

/** Closing or reloading the tab: the browser's own "Leave site?" while anything is unsaved. */
function onBeforeUnload(event: BeforeUnloadEvent) {
  if (unsaved.size > 0) event.preventDefault();
}

/**
 * Another page (a link, Back, a typed address): kept on this one, and its address put back,
 * unless the admin says to leave. Listened for in the capture phase, so it runs before the
 * app's own route listener, which never hears a move that was kept.
 */
function onHashChange(event: HashChangeEvent) {
  if (confirmLeave()) return;
  event.stopImmediatePropagation();
  history.replaceState(history.state, '', event.oldURL);
}

function watch(mark: symbol) {
  if (unsaved.size === 0) {
    window.addEventListener('beforeunload', onBeforeUnload);
    window.addEventListener('hashchange', onHashChange, { capture: true });
  }
  unsaved.add(mark);
}

function unwatch(mark: symbol) {
  unsaved.delete(mark);
  if (unsaved.size > 0) return;
  window.removeEventListener('beforeunload', onBeforeUnload);
  window.removeEventListener('hashchange', onHashChange, { capture: true });
}

/**
 * While `dirty` (a settings form with edits, a map editor with a change), leaving asks first:
 * closing the tab, another page, or another club in the switcher (confirmLeave).
 */
export function useUnsavedChanges(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const mark = Symbol('unsaved');
    watch(mark);
    return () => unwatch(mark);
  }, [dirty]);
}
