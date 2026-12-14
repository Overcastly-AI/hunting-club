// The attributes a kit control carries for the Chromium check (primitives.ts names the values).
import type { MeasuredControl, RuntimePrimitive } from './primitives';

/** Marks the button that opens a runtime primitive. */
export const opens = (id: RuntimePrimitive) => ({ 'data-ui-open': id });

/** Marks a control the check measures. */
export const measure = (id: MeasuredControl) => ({ 'data-ui-measure': id });
