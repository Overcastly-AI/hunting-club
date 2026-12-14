import { darkTheme, lightTheme, type Theme, type ThemePreference } from '@huntclub/design';
import { render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import { flat } from './styles';
import { inTheme } from './themeAudit';

/** A spot near the map chrome tests' map centre. */
export const NEAR = { lat: 40.8, lon: -77.85 };

/** Each app theme, with its design theme. */
export const THEMES: [ThemePreference, Theme][] = [
  ['dark', darkTheme],
  ['light', lightTheme],
];

/** The style of the `index`th element with `testID`, flattened. */
export const styleById = (testID: string, index = 0) =>
  flat(screen.getAllByTestId(testID)[index]!.props.style);

/** Draws `ui` in `theme` once `ready` shows; returns the drawn tree. */
export async function draw(ui: ReactElement, theme: ThemePreference, ready: string | RegExp) {
  const view = await render(await inTheme(ui, theme));
  await screen.findAllByText(ready);
  return view.container;
}
