import { type AppThemePreference, type TextSizePreference } from '@huntclub/design';
import { render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import type { TestInstance } from 'test-renderer';

import { renderWithRadio } from './renderWithRadio';
import { inTheme } from './themeAudit';

/** A restyled screen to audit. */
export type Case = {
  /** The screen, before any theme wraps it. */
  ui: () => ReactElement | Promise<ReactElement>;
  /** Text that shows once the screen has drawn (the theme loads first); unset: a button. */
  ready: string | RegExp | undefined;
  /** Presses and typing that bring the screen to the state under test. */
  then?: () => Promise<void>;
  /** Needs a radio (RadioProvider with the fake radio). */
  radio?: boolean;
  /** Spoken labels that must still be there: buttons, switches, then fields. */
  buttons?: readonly (string | RegExp)[];
  switches?: readonly string[];
  fields?: readonly string[];
  /** Drawn on the map: its own picture's colours (mapPictureColors) are allowed in its theme. */
  onMap?: boolean;
};

/** Draws a case (in a theme, when given) and brings it to its state; returns the tree. */
export async function showCase(
  c: Case,
  theme?: AppThemePreference,
  textSize?: TextSizePreference,
): Promise<TestInstance> {
  const ui = await c.ui();
  const themed = theme ? await inTheme(ui, theme, textSize) : ui;
  const container = c.radio
    ? (await renderWithRadio(themed)).view.container
    : (await render(themed)).container;
  if (c.ready !== undefined) await screen.findAllByText(c.ready);
  else await screen.findAllByRole('button');
  await c.then?.();
  return container;
}
