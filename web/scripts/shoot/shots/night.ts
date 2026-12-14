// The map styles' shots: the footer line in each style, and every surface over the night styles.
import { mapStyleEntry } from '@huntclub/shared';
import {
  chooseStyle,
  redLightLayersOpen,
  redLightTypedSearch,
  stackTooltipOn,
} from '../mapActions';
import { MAP_FRAME, OPEN_SHEET, SHELL_SIDEBAR_SLOT, SHELL_TOPBAR_SLOT } from '../selectors';
import { openStand } from '../standActions';
import { nightShell, nightTooltip, redLightSurfaces } from '../surfaceChecks';
import { type Shot } from '../types';
import { FOOTER_DESKTOP, FOOTER_EACH, NIGHT_SHELL_VIEWPORTS, SHELL_VIEWPORTS } from '../viewports';

/** The map styles' footer line and the night styles' surfaces, shell and tooltips. */
export const NIGHT_SHOTS: readonly Shot[] = [
  // The footer line in the map style's picture whatever the page's theme: dark styles on a dark
  // backing and halo in daylight too (UI Director's review of #367, 2026-12-11).
  ...(
    [
      ['night-scout', 'nightScout', FOOTER_EACH],
      ['red-light', 'redLight', FOOTER_EACH],
      ['aerial', 'aerial', FOOTER_DESKTOP],
    ] as const
  ).map(([name, id, only]): Shot => ({
    name: `my-club-${name}`,
    scenario: 'trial',
    hash: '#/club',
    act: chooseStyle(mapStyleEntry(id).label),
    only,
    ...(id === 'redLight' ? { check: redLightSurfaces } : {}),
    ...(id === 'nightScout' ? { check: nightShell } : {}),
  })),
  // Red light with a place typed: the search field's clear icon in its reds (UI Director's review
  // of #370, 2026-12-11).
  {
    name: 'my-club-red-light-search',
    scenario: 'trial',
    hash: '#/club',
    act: redLightTypedSearch,
    only: FOOTER_EACH,
    check: redLightSurfaces,
  },
  // The icon stack's tooltip on the night styles: their dark surface, never a light slab (the same).
  {
    name: 'my-club-night-scout-tooltip',
    scenario: 'trial',
    hash: '#/club',
    act: stackTooltipOn('nightScout'),
    only: FOOTER_DESKTOP,
    check: nightTooltip,
  },
  {
    name: 'my-club-red-light-tooltip',
    scenario: 'trial',
    hash: '#/club',
    act: stackTooltipOn('redLight'),
    only: FOOTER_DESKTOP,
    check: async (page, label, problems) => {
      await nightTooltip(page, label, problems);
      await redLightSurfaces(page, label, problems);
    },
  },
  // The whole shell round a night map (UI Director's review of #371, 2026-12-11): the sidebar, the
  // topbar, the inset and the panel in the style's theme at 1024 and 1280, both page themes; the
  // stand drawer on a phone, its rows scrolled into reach; Stands and zones keeps the page's.
  ...(
    [
      ['night-scout', 'nightScout'],
      ['red-light', 'redLight'],
    ] as const
  ).flatMap(([name, id]): Shot[] => {
    const check = id === 'redLight' ? redLightSurfaces : nightShell;
    return [
      {
        name: `my-club-${name}-shell`,
        scenario: 'trial',
        hash: '#/club',
        act: chooseStyle(mapStyleEntry(id).label),
        viewports: NIGHT_SHELL_VIEWPORTS,
        check,
      },
      {
        name: `my-club-${name}-stand`,
        scenario: 'trial',
        hash: '#/club',
        act: async (page) => {
          await chooseStyle(mapStyleEntry(id).label)(page);
          await openStand(page);
          await page.evaluate(
            `(() => { const d = document.querySelector('${OPEN_SHEET}'); for (const el of [d, ...d.querySelectorAll('*')]) if (el.scrollHeight > el.clientHeight + 1 && getComputedStyle(el).overflowY !== 'visible') el.scrollTop = el.scrollHeight; })()`,
          );
          await page.waitForTimeout(250);
        },
        viewports: [SHELL_VIEWPORTS[2]!],
        check,
      },
    ];
  }),
  {
    name: 'stands-red-light',
    scenario: 'trial',
    hash: '#/stands',
    act: async (page) => {
      await chooseStyle(mapStyleEntry('redLight').label)(page);
      await page.waitForTimeout(400);
    },
    viewports: [SHELL_VIEWPORTS[0]!],
    only: [[1280, 'light']],
    check: async (page, label, problems) => {
      const themed = await page.evaluate<string[]>(
        `[${JSON.stringify([SHELL_TOPBAR_SLOT, SHELL_SIDEBAR_SLOT, MAP_FRAME].join(', '))}].flatMap((s) => [...document.querySelectorAll(s)]).map((el) => el.closest('[data-theme]')?.getAttribute('data-theme') ?? '').filter((t) => t && t !== document.documentElement.getAttribute('data-theme'))`,
      );
      if (themed.length)
        problems.push(`${label}: the shell takes ${themed.join(', ')}, not the page's`);
    },
  },
  // Every surface over Red light at once, Layers open (UI Director's ruling, 2026-12-11).
  {
    name: 'my-club-red-light-layers',
    scenario: 'trial',
    hash: '#/club',
    act: redLightLayersOpen,
    only: FOOTER_EACH,
    check: redLightSurfaces,
  },
];
