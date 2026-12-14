// The kit's markers for the Chromium check (web/scripts/ui-check.ts): the runtime primitives it
// opens and the controls it measures (gallery.tsx).
import type { UiControlName } from '@huntclub/design';

/**
 * The primitives that run in the browser (portals, focus, the top layer), each opened by the
 * kit button marked `data-ui-open="<id>"`: the Chromium check opens every one under the real
 * CSP. The value is what the opened primitive's root is marked with (`data-slot`).
 */
export const RUNTIME_PRIMITIVES = {
  dialog: 'dialog-content',
  'alert-dialog': 'alert-dialog-content',
  popover: 'popover-content',
  'dropdown-menu': 'dropdown-menu-content',
  select: 'native-select',
  tooltip: 'tooltip-content',
  toast: 'toast',
  sheet: 'sheet-content',
} as const;

export type RuntimePrimitive = keyof typeof RUNTIME_PRIMITIVES;

/**
 * Controls the Chromium check measures (`data-ui-measure`): the drawn height (and width, for a
 * square or a switch) against its uiControl size on desktop and on touch, and the 48 x 48 touch
 * hit area.
 */
export const MEASURED_CONTROLS = {
  'button-default': { height: 'control' },
  'button-sm': { height: 'controlSm' },
  'button-lg': { height: 'controlLg' },
  'button-icon': { height: 'controlIcon', width: 'controlIcon' },
  'button-icon-sm': { height: 'controlIconSm', width: 'controlIconSm' },
  input: { height: 'field' },
  select: { height: 'field' },
  switch: { height: 'switchHeight', width: 'switchWidth' },
  checkbox: { height: 'check', width: 'check' },
  radio: { height: 'check', width: 'check' },
  'tabs-trigger': { height: 'tabsTrigger' },
  chip: { height: 'badge' },
} as const satisfies Record<string, { height: UiControlName; width?: UiControlName }>;

export type MeasuredControl = keyof typeof MEASURED_CONTROLS;
