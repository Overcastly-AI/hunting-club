// The admin's base stylesheet as a pure function of the font URL: the Vite plugin
// (../../global-stylesheet.ts) writes it to a hashed file at build time, so the page needs no
// inline styles under its Content-Security-Policy; tests and `vite dev` use globalCss(). It is
// the Archivo face and the token variables (the map's `--map-chrome-*` sizes among them) under
// the UI kit's Tailwind stylesheet (src/ui.css), in the `base` cascade layer.
import { baseCss, layerCss } from '@huntclub/design';

/** The font face, the token and theme variables, and the page's base. */
export function globalCssFor(fontUrl: string): string {
  return layerCss('base', baseCss(fontUrl));
}
