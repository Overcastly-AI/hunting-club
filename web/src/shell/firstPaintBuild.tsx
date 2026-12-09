// Build time only (the Vite plugin ../../first-paint.ts): the admin's first paint, written into
// index.html from the same components the app draws while it loads, and the small script and
// stylesheet that choose which page's placeholder shows before any of the app's code has run.
// Nothing here is retyped: the markup is ShellSkeleton's, the pages are PAGES, the map style is
// mapStyleIdOf over the stored choices and the colours are the token stylesheet's
// (`--map-style-ground` under MAP_STYLE_ATTRIBUTE, the theme's canvas on the page).
import { MAP_STYLE_ATTRIBUTE, THEME_ATTRIBUTE, THEME_NAMES } from '@huntclub/design';
import {
  ADMIN_PATH,
  BASEMAP_LAYER_IDS,
  CLUB_MAP_LAYER_CHOICES,
  mapStyleIdOf,
  parseLayerChoices,
  SECURE_KEYS,
} from '@huntclub/shared';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  FIRST_PAINT_ATTRIBUTE,
  FIRST_PAINT_PAGE_ATTRIBUTE,
  InFirstPaint,
} from '../components/firstPaint';
import { LAYERS_STORAGE_KEY, LEGACY_BASEMAP_KEY } from '../map/basemap';
import type { ColorTheme } from '../theme/useColorTheme';
import { HOME_PATH, PAGES } from './routes';
import { ShellSkeleton } from './ShellSkeleton';

/** The web's themes (it offers no red light), as useColorTheme resolves them. */
const WEB_THEMES: readonly ColorTheme[] = ['dark', 'light'];

/** Every page's first-paint placeholder, each hidden until the script names its page. */
export function firstPaintHtml(): string {
  return PAGES.map(
    (page) =>
      `<div ${FIRST_PAINT_PAGE_ATTRIBUTE}="${page.path}">${renderToStaticMarkup(
        <InFirstPaint.Provider value>
          <ShellSkeleton path={page.path} />
        </InFirstPaint.Provider>,
      )}</div>`,
  ).join('');
}

/** Shows the named page's placeholder (display: contents, so the shell lays out as in the app). */
export function firstPaintCss(): string {
  return [
    `[${FIRST_PAINT_PAGE_ATTRIBUTE}] { display: none; }`,
    ...PAGES.map(
      (page) =>
        `html[${FIRST_PAINT_ATTRIBUTE}="${page.path}"] [${FIRST_PAINT_PAGE_ATTRIBUTE}="${page.path}"] { display: contents; }`,
    ),
  ].join('\n');
}

/**
 * The map style a club map draws for each stored basemap and style theme in each web theme
 * (`basemap/styleTheme/theme`), from mapStyleIdOf over the parsed choices.
 */
export function firstPaintMapStyles(): Record<string, string> {
  const styles: Record<string, string> = {};
  for (const basemap of BASEMAP_LAYER_IDS)
    for (const styleTheme of [null, ...THEME_NAMES])
      for (const theme of WEB_THEMES)
        styles[`${basemap}/${styleTheme ?? ''}/${theme}`] = mapStyleIdOf(
          parseLayerChoices({ basemap, styleTheme }, CLUB_MAP_LAYER_CHOICES),
          theme,
        );
  return styles;
}

/**
 * The first-paint script: a tiny classic script loaded after the theme bootstrap, before the
 * body is parsed. On the admin's root with a kept session (hasKeptSession) and a page it knows
 * (currentPath), it names that page on <html> and the map style this browser will draw
 * (storedLayerChoices in the resolved theme), so the placeholder's map fills with that style's
 * own ground at first paint. Anything unreadable leaves the page as it was: React draws it.
 */
export function firstPaintJs(): string {
  const json = JSON.stringify;
  const root = ADMIN_PATH.replace(/\/$/, '');
  return (
    `(function(){try{var d=document.documentElement,s=localStorage;` +
    `if(location.pathname.replace(/\\/+$/,'')!==${json(root)}||!s.getItem(${json(SECURE_KEYS.webClubRefreshToken)}))return;` +
    `var p=location.hash.replace(/^#\\/?/,'')||${json(HOME_PATH)};` +
    `if(${json(PAGES.map((page) => page.path))}.indexOf(p)<0)return;` +
    `var c={},r=s.getItem(${json(LAYERS_STORAGE_KEY)});` +
    `if(r===null)c={basemap:s.getItem(${json(LEGACY_BASEMAP_KEY)})};else try{c=JSON.parse(r)||{}}catch(e){}` +
    `var b=${json(BASEMAP_LAYER_IDS)}.indexOf(c.basemap)<0?${json(CLUB_MAP_LAYER_CHOICES.basemap)}:c.basemap;` +
    `var t=${json(THEME_NAMES)}.indexOf(c.styleTheme)<0?${json(CLUB_MAP_LAYER_CHOICES.styleTheme ?? '')}:c.styleTheme;` +
    `var a=d.getAttribute(${json(THEME_ATTRIBUTE)});` +
    `if(${json(WEB_THEMES)}.indexOf(a)<0)a=window.matchMedia&&matchMedia('(prefers-color-scheme: light)').matches?'light':'dark';` +
    `d.setAttribute(${json(MAP_STYLE_ATTRIBUTE)},${json(firstPaintMapStyles())}[b+'/'+t+'/'+a]);` +
    `d.setAttribute(${json(FIRST_PAINT_ATTRIBUTE)},p)}catch(e){}})();\n`
  );
}
