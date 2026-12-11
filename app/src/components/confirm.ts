/**
 * What a screen reader says on a control that confirms by a deliberate gesture (slide across,
 * press and hold): the standard activate gesture (double-tap) confirms it instead.
 */
export const DOUBLE_TAP_TO_CONFIRM = 'Double-tap to confirm';

/** How long a press-and-hold control must be held to confirm (ms): a bump never does it. */
export const HOLD_TO_CONFIRM_MS = 2_000;

/** Under a press-and-hold control's name: how to use it, then while it is held. */
export const HOLD_COPY = { how: 'Press and hold', holding: 'Keep holding' } as const;
