// The admin pages' layouts, in the map-first look (docs/DESIGN.md): the map is the page on
// My club, with plates floating on it; away from the map, content is tables and
// rows divided by hairlines, never boxes around each part. Components draw themselves
// (components/ui/styles); this file only places them. Theme tokens only.
import { sizes } from '@huntclub/design';
import { SHELL } from '../components/ui/sizes';
import {
  color,
  DESKTOP,
  gap,
  HAIR,
  PHONE,
  SELECTED_EDGE,
  SHELL_BARS,
  SHORT,
  text,
} from '../components/ui/styles/shared';
import { SHELL_VIEW_HEIGHT } from '../shell/layout';

const common = `
.page-pad { padding: 0 ${gap(6)} ${gap(10)}; max-width: calc(${SHELL.contentMaxWidth}px + 2 * ${gap(6)}); margin: 0 auto; }
${SHELL_BARS} { .page-pad { padding: 0 ${gap(4)} ${gap(8)}; } }
.loading--stats, .loading--page { gap: ${gap(3)}; }
.stale-notice { margin-bottom: ${gap(4)}; }
.quiet { color: ${color('textSecondary')}; }
.section-title { ${text('title3')}; display: flex; align-items: baseline; gap: ${gap(2)}; margin: 0 0 ${gap(3)}; }
.section-title__count { color: ${color('textSecondary')}; }
.section-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: ${gap(3)};
  margin: ${gap(8)} 0 ${gap(3)}; }
.section-head .section-title { margin: 0; }
.ui-table-wrap + .section-title, .ui-table-wrap + .section-head { margin-top: ${gap(8)}; }
.form-plate { display: grid; gap: ${gap(4)}; max-width: 560px; }
.form-plate__actions { display: flex; flex-wrap: wrap; gap: ${gap(2)}; }
.form-note { ${text('body')}; color: ${color('textSecondary')}; margin: 0; max-width: 68ch; }
.form-error { ${text('label')}; color: ${color('danger')}; margin: ${gap(2)} 0 0; }
.stack-action { display: grid; gap: ${gap(1)}; justify-items: end; }
.filters { display: flex; flex-wrap: wrap; align-items: flex-end; gap: ${gap(3)}; margin-bottom: ${gap(4)}; }
.filters__search { flex: 1 1 18rem; }
/* Date fields: the same field box as the search, a fixed share of the row, wrapping side by side. */
.filters__date { flex: 0 1 15rem; min-width: 10rem; }
.filters__date .ui-input { display: flex; align-items: center; }
${PHONE} { .filters__date { flex: 1 1 0; } }
/* The season preset: as wide as its longest name, a full row on a phone. */
.filters__season { flex: 0 1 15rem; min-width: 12rem; }
${PHONE} { .filters__season { flex: 1 1 100%; } }
.filters .ui-choice-group__legend { margin-bottom: ${gap(2)}; }
`;

/** A map page's height: what the shell leaves it (shell/layout.ts), on every layout. */
const VIEW_HEIGHT = `var(${SHELL_VIEW_HEIGHT})`;

/** Lists beside a small map: the map on top on phones, to the right (sticky) from desktop. */
const besideMap = `
.beside-map { display: grid; gap: ${gap(6)}; }
.beside-map__lists { min-width: 0; }
.beside-map__map { order: -1; height: ${SHELL.insetMapHeightPhone}px; border-radius: var(--radius-lg); border: ${HAIR}; }
${DESKTOP} {
  .beside-map { grid-template-columns: minmax(0, 1fr) 360px; align-items: start; }
  .beside-map__map { order: 0; height: ${SHELL.insetMapHeight}px; position: sticky; top: ${gap(6)}; }
}
.place { display: inline-flex; align-items: center; gap: ${gap(3)}; font-weight: 700; }
.place__mark { display: inline-grid; place-items: center; width: ${sizes.standMarker}px; height: ${sizes.standMarker}px; flex: none;
  border-radius: var(--radius-stand-marker); border: var(--control-border) solid ${color('borderControl')};
  background: ${color('raised')}; }
.count-tables { display: grid; gap: ${gap(6)}; margin-top: ${gap(6)}; }
${DESKTOP} { .count-tables { grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; } }
.count-table .ui-table-wrap { max-height: 420px; overflow-y: auto; }
.estimate { max-width: 420px; }
.estimate .ui-stat-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.status-reason { display: inline-flex; flex-wrap: wrap; align-items: center; gap: ${gap(2)}; }
`;

/**
 * Stands and areas: the list and the club's map side by side from desktop (the list in a pane
 * as wide as My club's panel, the map the rest of the window's height), and on a phone on its
 * side (SHORT_MEDIA: a band there was 137 px tall), where the list is the side sheet's column and
 * the map the rest, between the bars. Narrower and taller, the map is a band on top (40% of the
 * window, held under the top bar while the list scrolls) over the list. Each row is one 64 px
 * button: the place's mark, its name and what it is.
 */
const places = `
.places { display: grid; }
.places__list { min-width: 0; padding: ${gap(5)} ${gap(4)} ${gap(8)}; }
.places__map { order: -1; position: sticky; top: 0; z-index: 2; height: 40vh; height: 40dvh;
  border-bottom: ${HAIR}; }
${DESKTOP} {
  .places { grid-template-columns: ${SHELL.sidePanelWidth}px minmax(0, 1fr); height: ${VIEW_HEIGHT}; }
  .places__list { min-height: 0; overflow-y: auto; padding: ${gap(6)} ${gap(6)} ${gap(8)}; border-right: ${HAIR}; }
  .places__map { order: 0; position: relative; top: auto; height: auto; min-height: 0; border-bottom: 0; }
}
.place-list { list-style: none; margin: 0 0 ${gap(8)}; padding: 0; }
.place-list > li + li { border-top: ${HAIR}; }
/* Under the map band, a row scrolled to from the map stops below it. */
.place-card { display: flex; align-items: center; gap: ${gap(3)}; box-sizing: border-box; width: 100%;
  min-height: 64px; margin: 0; padding: ${gap(2)} ${gap(2)}; border: 0; border-radius: var(--radius-sm);
  background: transparent; color: ${color('text')}; font: inherit; text-align: left; cursor: pointer;
  scroll-margin-top: calc(40dvh + ${gap(2)}); }
${DESKTOP} { .place-card { scroll-margin-top: 0; } }
${SHORT} {
  .places { grid-template-columns: min(var(--map-chrome-sheet-side-width), 50%) minmax(0, 1fr);
    height: ${VIEW_HEIGHT}; }
  .places__list { min-height: 0; overflow-y: auto; padding: ${gap(4)} ${gap(4)} ${gap(8)}; border-right: ${HAIR}; }
  .places__map { order: 0; position: relative; top: auto; height: auto; min-height: 0; border-bottom: 0; }
  .place-card { scroll-margin-top: 0; }
}
.place-card--hot { background: ${color('raised')}; }
.place-card[aria-pressed='true'] { background: ${color('raised')}; box-shadow: ${SELECTED_EDGE}; }
.place-card:focus-visible { outline: 3px solid ${color('focusRing')}; outline-offset: -3px; }
.place-card__text { flex: 1; min-width: 0; display: grid; }
.place-card__name { ${text('label')}; font-weight: 750; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.place-card__detail { ${text('body')}; color: ${color('textSecondary')}; }
.place-card .ui-badge { flex: none; }
/* An area's own outline, on the map's ground (the same in both themes, like the map). */
.place__mark--area { background: var(--color-map-ground); border: 0; }
`;

/** A person: initials in a ring, the name, the role under it. */
const roster = `
.person { display: inline-flex; align-items: center; gap: ${gap(3)}; min-width: 0; }
.person__text { display: grid; min-width: 0; }
.person__name { ${text('label')}; font-weight: 750; }
.person__role { ${text('caption')}; color: ${color('textSecondary')}; }
/* The roster and, beside it from desktop (after it on phones), the club's invite QR and link. */
.roster { display: grid; gap: ${gap(8)}; }
.roster__members { min-width: 0; }
.roster__members > .ui-empty { padding-left: 0; padding-right: 0; }
.roster__invite { padding-top: ${gap(5)}; border-top: ${HAIR}; }
${DESKTOP} {
  .roster { grid-template-columns: minmax(0, 1fr) 320px; align-items: start; }
  .roster__invite { position: sticky; top: ${gap(6)}; padding: 0 0 0 ${gap(6)}; border: 0; border-left: ${HAIR}; }
}
.invite { display: grid; gap: ${gap(5)}; justify-items: start; }
.invite__start { display: grid; gap: ${gap(4)}; justify-items: start; }
.invite__start .form-note { margin: 0; }
.invite__link { display: grid; gap: ${gap(3)}; width: 100%; }
.invite__link .ui-input { ${text('code')}; text-overflow: ellipsis; }
.invite__link .ui-button { justify-self: start; }
`;

/** The QR code: dark modules on a light ground with its quiet zone, in both themes. */
const qr = `
.qr { display: block; width: min(240px, 100%); border-radius: var(--radius-md); overflow: hidden; }
.qr svg { display: block; width: 100%; height: auto; }
`;

/** Page not found: the crossed-out pin, one line and the ways back. */
const notFound = `
.not-found { display: grid; gap: ${gap(3)}; justify-items: start; }
.not-found__icon { display: grid; color: ${color('textSecondary')}; }
.not-found__links { display: flex; flex-wrap: wrap; gap: ${gap(2)}; margin-top: ${gap(2)}; }
`;

const billing = `
.billing { display: grid; gap: ${gap(5)}; max-width: 760px; }
.billing__free { ${text('body')}; display: flex; align-items: center; gap: ${gap(2)}; margin: ${gap(8)} 0 0;
  padding-top: ${gap(4)}; border-top: ${HAIR}; color: ${color('textSecondary')}; max-width: 760px; }
.billing__free svg { flex: none; color: ${color('fresh')}; }
.billing__invoices { margin-top: ${gap(3)}; }
.billing__invoices .ui-empty { padding: ${gap(4)} 0 0; border-top: ${HAIR}; }
`;

export const pagesCss = () => [common, besideMap, places, roster, qr, notFound, billing].join('\n');
