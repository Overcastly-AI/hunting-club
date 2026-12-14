import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { uiThemes } from '../theme';

/**
 * Each hand-ported component (app/src/ui), rendered and measured, against the web kit
 * (packages/ui/src/components): the web's class names the size, radius or type style, both are
 * generated from ui.ts, and the app's drawn value equals that token.
 */
export const ui = uiThemes.dark;
const KIT = join(__dirname, '..', '..', '..', 'packages', 'ui', 'src', 'components');
export const web = (file: string) =>
  readFileSync(join(KIT, file.includes('/') ? `${file}.ts` : `${file}.tsx`), 'utf8');
export const flat = (style: unknown) =>
  (StyleSheet.flatten(style as never) ?? {}) as Record<string, number | string | undefined>;
/** The button screen readers call `name`. */
export const button = (name: string) => screen.getByRole('button', { name });
/** Tailwind's spacing step (4 px): `p-3` is 12. */
export const step = (n: number) => n * 4;
/** A rendered node's own style. */
export const styleOf = (node: unknown) => flat((node as { props: { style: unknown } }).props.style);
export const textOf = styleOf;
export const typeOf = (name: keyof typeof ui.text) => ({
  fontSize: ui.text[name].size,
  lineHeight: ui.text[name].lineHeight,
});

/** One row of the parity table: what was measured, what the web says, and the token. */
export type Row = [
  label: string,
  measured: unknown,
  webClass: string,
  webFile: string,
  token: unknown,
];
export const check = (rows: Row[]) => {
  for (const [label, measured, webClass, file, token] of rows) {
    expect([label, web(file).includes(webClass)]).toEqual([label, true]);
    expect([label, measured]).toEqual([label, token]);
  }
};
