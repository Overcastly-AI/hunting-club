/**
 * The app's one dialog (a question or a note), drawn by DialogHost (dialog.tsx) in the app's
 * theme. The phone's own Alert.alert follows the phone's light or dark setting, not the app's,
 * so in red light it flashes a white or blue box: no screen calls it (UI audit, 2026-12-18).
 * Anything may ask, a screen or plain code (a permission flow); requests wait their turn and are
 * shown one at a time, the oldest first.
 */

/** Words on the buttons every dialog shares. */
export const DIALOG_BUTTONS = {
  notNow: 'Not now',
  ok: 'OK',
} as const;

/** `cancel` is the way out (Android's back button and VoiceOver's escape press it). */
export type DialogButtonRole = 'default' | 'cancel' | 'destructive';

export type DialogButton = {
  text: string;
  role?: DialogButtonRole;
  onPress?: () => void;
};

export type DialogRequest = {
  id: number;
  title: string;
  body: string;
  buttons: readonly DialogButton[];
};

let queue: readonly DialogRequest[] = [];
let nextId = 1;
/** The open modals' dialog slots (DialogSlot), in the order they mounted: the last is on top. */
let slots: readonly number[] = [];
let nextSlot = 1;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());

/**
 * The dialog queue. `show` is looked up on this object at each call, so tests answer dialogs by
 * spying on it (test-utils/alerts.ts), as they once did on Alert.alert. Arrow functions: React
 * reads `current` and `subscribe` unbound (useSyncExternalStore).
 */
export const dialogs = {
  /** Queues a dialog. Every button closes it, then runs its onPress. */
  show: (title: string, body: string, buttons: readonly DialogButton[]): void => {
    queue = [...queue, { id: nextId++, title, body, buttons }];
    changed();
  },
  /** The dialog on screen now, if any. */
  current: (): DialogRequest | undefined => queue[0],
  subscribe: (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  /** A new dialog slot's id (DialogSlot), not yet open. */
  newSlot: (): number => nextSlot++,
  /** Opens slot `id` on top of the others; returns what closes it again. */
  openSlot: (id: number): (() => void) => {
    slots = [...slots.filter((slot) => slot !== id), id];
    changed();
    return () => {
      slots = slots.filter((slot) => slot !== id);
      changed();
    };
  },
  /**
   * The slot the dialog draws in: the modal opened last (a Sheet, an AlertScreen), else none (the
   * app's root DialogHost). iOS presents a modal from the screen under it, and a screen that
   * already presents one (a Sheet) refuses a second, so a dialog over a modal must be drawn from
   * inside that modal.
   */
  topSlot: (): number | undefined => slots[slots.length - 1],
  /** Closes dialog `id`, then runs `button`'s onPress. */
  answer: (id: number, button: DialogButton | undefined): void => {
    queue = queue.filter((request) => request.id !== id);
    changed();
    button?.onPress?.();
  },
};

/**
 * What closing a dialog without a button press means (Android's back button, VoiceOver's
 * escape): its cancel button, else its only button (a note's OK). A question with no way out
 * stays up.
 */
export function dismissButton(buttons: readonly DialogButton[]): DialogButton | undefined {
  return (
    buttons.find((b) => b.role === 'cancel') ?? (buttons.length === 1 ? buttons[0] : undefined)
  );
}

export type ConfirmOptions = {
  /** `ok` gives something up: drawn as destructive. */
  destructive?: boolean;
  /** The way out's words (default "Not now"). */
  cancel?: string;
};

/** A question with a way out: resolves true for `ok`, false for the way out (or back). */
export function confirm(
  title: string,
  body: string,
  ok: string,
  { destructive = false, cancel = DIALOG_BUTTONS.notNow }: ConfirmOptions = {},
): Promise<boolean> {
  return new Promise((resolve) =>
    dialogs.show(title, body, [
      { text: cancel, role: 'cancel', onPress: () => resolve(false) },
      { text: ok, role: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
    ]),
  );
}

/** A note with one OK button, for news that needs no decision. */
export function inform(title: string, body: string): void {
  dialogs.show(title, body, [{ text: DIALOG_BUTTONS.ok }]);
}
