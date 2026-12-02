// The admin pages' layouts, in the map-first look (docs/DESIGN.md): the map is the page on
// sign-in and My club, with plates floating on it; away from the map, content is tables and
// rows divided by hairlines, never boxes around each part. Components draw themselves
// (components/ui/styles); this file only places them. Theme tokens only.
import { opacity, SAFE_AREA, sizes, SHORT_MEDIA, textRulesCss, textScale } from '@huntclub/design';
import { SHELL } from '../components/ui/sizes';
import {
  color,
  FLOATING,
  DESKTOP,
  gap,
  HAIR,
  PHONE,
  SELECTED_EDGE,
  SHELL_BARS,
  SHORT,
  TAB_BAR_HEIGHT,
  TAP,
  text,
  TOP_BAR,
} from '../components/ui/styles/shared';

const common = `
.page-pad { padding: ${gap(6)} ${gap(8)}; max-width: calc(${SHELL.contentMaxWidth}px + 2 * ${gap(8)}); margin: 0 auto; }
${PHONE} { .page-pad { padding: ${gap(5)} ${gap(4)}; } }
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

/** Sign-in: the form on a plate over the sample property; on a phone, the map is a band on top. */
const signin = `
.signin { position: relative; display: flex; align-items: center; min-height: 100vh; isolation: isolate;
  padding: ${gap(10)}; }
.signin__map { position: absolute; inset: 0; z-index: -1; }
/* The sample's aerial, dimmed into the plain ground: a quiet backdrop, never competing with the form. */
.signin__map .plan__basemap { opacity: ${opacity.backdrop}; }
/* Sized to its contents and centred on the map's height: no empty slab under the form. */
.signin__door { position: relative; display: flex; flex-direction: column; gap: ${gap(4)}; width: 440px;
  padding: ${gap(8)} ${gap(8)} ${gap(5)}; ${FLOATING} }
/* The field on the plate: the plate fill inside the control edge (the placeholder is textTertiary, 4.5:1 on it). */
.signin__door .ui-input { background: ${color('plate')}; }
.signin__brand { display: flex; align-items: center; gap: ${gap(3)}; }
.signin__app-name { ${text('title3')}; margin: 0; }
.signin__door .ui-page-header { margin: ${gap(6)} 0 0; }
${textRulesCss('.signin__door .ui-page-header__title', textScale.display)}
.signin__door .ui-page-header__description { ${text('body')}; }
.signin__form { display: grid; gap: ${gap(4)}; }
.signin__code { ${text('codeField')}; }
.signin__secondary { display: flex; flex-wrap: wrap; gap: ${gap(2)}; }
.signin__note { ${text('body')}; color: ${color('textSecondary')}; margin: 0; }
.signin__error { ${text('label')}; color: ${color('danger')}; margin: 0; }
.signin__footer { padding-top: ${gap(4)}; border-top: ${HAIR}; display: grid; gap: ${gap(1)};
  color: ${color('textSecondary')}; }
.signin__footer p { margin: 0; }
.signin__legal { display: flex; gap: ${gap(5)}; }
.signin__legal a { ${text('label')}; display: inline-flex; align-items: center; min-height: ${TAP};
  color: ${color('accentText')}; }
/* Top right, never under the form's plate: it wraps before it reaches the plate's room. */
.signin__sample { position: absolute; right: ${gap(6)}; top: ${gap(6)}; margin: 0; padding: ${gap(2)} ${gap(3)};
  max-width: calc(100% - ${SHELL.signInDoorRoom}px - ${gap(6)}); ${text('label')}; ${FLOATING} }
/* A phone on its side: the plate starts near the top, so the field is in the first screen. */
@media ${SHORT_MEDIA} { .signin { padding: ${gap(4)} ${gap(6)}; } .signin__door { padding-top: ${gap(5)}; } }
${PHONE} {
  .signin { flex-direction: column; align-items: stretch; padding: 0; }
  .signin__map { position: relative; inset: auto; z-index: 0; order: -1; height: ${SHELL.signInMapHeightPhone}px; flex: none; }
  .signin__door { width: auto; min-height: 0; flex: 1; margin: -${gap(4)} 0 0; padding: ${gap(6)} ${gap(4)} ${gap(4)};
    border-radius: var(--radius-xl) var(--radius-xl) 0 0; z-index: 1; }
  .signin__door .ui-page-header { margin-top: ${gap(2)}; }
  .signin__sample { top: ${gap(3)}; bottom: auto; left: ${gap(3)}; right: auto; max-width: calc(100% - 2 * ${gap(3)});
    ${text('caption')}; font-weight: 700; }
}
`;

/**
 * My club: the map fills the page (between the top bar and the tab bar on a phone), with the
 * map chrome on it (map/styles.ts); the side panel beside it on a desktop, and below that the
 * same panel as the bottom sheet over the map (docs/DESIGN.md "Map chrome" 9).
 */
/** On a phone a map page is the viewport less the top bar and the tab bar, and the insets they grow by. */
const PHONE_BARS = `${SHELL.topBarHeight}px - ${TAB_BAR_HEIGHT} - ${SAFE_AREA.top} - ${SAFE_AREA.bottom}`;

const clubview = `
.clubview { position: relative; display: grid; overflow: hidden; isolation: isolate;
  /* The visible height (dvh: not under Safari's toolbar), less the home indicator; vh before it
     for browsers without dvh. */
  height: calc(100vh - ${SAFE_AREA.bottom}); height: calc(100dvh - ${SAFE_AREA.bottom}); }
.clubview > .clubview__map { position: absolute; inset: 0; }
.clubview__pill { display: contents; }
.clubview__facts { ${text('body')}; color: ${color('textSecondary')}; margin: 0 0 ${gap(2)}; }
/* The sheet's peek: what the admin acts on, and the chip that opens Needs you. */
.clubview__peek { display: flex; align-items: center; gap: ${gap(2)}; min-width: 0; }
.clubview__lead { ${text('label')}; font-weight: 750; flex: 1; min-width: 0; margin: 0; overflow: hidden;
  text-overflow: ellipsis; white-space: nowrap; }
.clubview__chip { flex: none; display: inline-flex; align-items: center; min-height: ${TAP}; margin: 0;
  padding: 0 ${gap(3)}; border: var(--control-border) solid ${color('borderControl')}; border-radius: var(--radius-full);
  background: ${color('raised')}; color: ${color('text')}; font-size: 1rem; cursor: pointer; white-space: nowrap; }
.clubview__chip:hover { background: ${color('pressed')}; }
.clubview__chip:focus-visible { outline: 3px solid ${color('focusRing')}; outline-offset: 2px; }
.clubview__editor[hidden] { display: none; }
.clubview__side > *, .map-sheet__body > * { flex: none; }
/* A column that scrolls: flex, so no row shrinks under its contents (grid rows would). */
.clubview__side { display: flex; flex-direction: column; gap: ${gap(6)}; min-height: 0; overflow-y: auto;
  padding: ${gap(5)} ${gap(5)} ${gap(8)}; background: ${color('plate')}; border-left: ${HAIR}; }
/* The overdue alert in one line, its details button (the whole rule) at the line's end. */
.clubview__overdue { display: flex; align-items: center; gap: ${gap(1)}; padding-top: ${gap(2)}; border-top: ${HAIR}; }
.clubview__details { display: inline-flex; align-items: center; justify-content: center; width: ${TAP}; padding: 0;
  color: ${color('textSecondary')}; background: transparent; }
.clubview__details-panel.ui-popover__panel:not([hidden]) { width: min(280px, calc(100vw - 2 * ${gap(4)})); min-width: 0;
  padding: ${gap(3)}; }
.side-section__title { ${text('title3')}; display: flex; justify-content: space-between; align-items: baseline;
  margin: 0 0 ${gap(2)}; }
.side-section__count { color: ${color('textSecondary')}; }
.side-section__title:focus { outline: none; }
.side-section__title:focus-visible { outline: 3px solid ${color('focusRing')}; outline-offset: 2px; }
/* One header row: the title and the "+" menu. */
.side-section__head { display: flex; align-items: center; gap: ${gap(1)}; margin: 0 0 ${gap(2)}; }
.side-section__head .side-section__title { flex: 1; min-width: 0; margin: 0; white-space: nowrap; }
.side-section__add { display: inline-flex; align-items: center; justify-content: center; gap: ${gap(1)};
  min-width: ${TAP}; padding: 0 ${gap(3)} 0 ${gap(2)}; ${text('label')};
  border: var(--control-border) solid ${color('borderControl')}; }
.add-menu.ui-popover__panel:not([hidden]) { display: grid; gap: ${gap(2)}; min-width: 200px; padding: ${gap(2)}; }
.side-section__note { ${text('body')}; color: ${color('textSecondary')}; margin: 0; }
.side-section__note a { color: ${color('accentText')}; font-weight: 650; }
/* An explainer kept to one line: its link or details button says the rest. */
.side-section__one-line { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
/* A stand or area: its icon, name and a chevron, the whole row one 48 px target. */
.place-row { display: flex; align-items: center; gap: ${gap(3)}; box-sizing: border-box; width: 100%; min-height: ${TAP};
  margin: 0; padding: ${gap(1)} ${gap(1)}; border: 0; border-radius: var(--radius-sm); background: transparent;
  color: ${color('text')}; font: inherit; text-align: left; }
button.place-row { cursor: pointer; }
button.place-row:hover { background: ${color('raised')}; }
button.place-row:focus-visible { outline: 3px solid ${color('focusRing')}; outline-offset: -3px; }
button.place-row:disabled { cursor: default; color: ${color('textTertiary')}; background: transparent; }
.place-row > svg { flex: none; }
.place-row__name { ${text('body')}; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.place-row__chevron { color: ${color('textSecondary')}; }
.place-row__area .plan__area { fill: currentColor; stroke: currentColor; }
/* The map key: folded away under one 48 px line, the marks drawn with the map's own classes. */
.map-key__summary { ${text('label')}; font-weight: 750; display: flex; align-items: center; gap: ${gap(2)};
  min-height: ${TAP}; cursor: pointer; list-style: none; }
.map-key__summary::-webkit-details-marker { display: none; }
.map-key__summary::after { content: ''; width: 8px; height: 8px; margin-left: ${gap(1)}; border: solid currentColor;
  border-width: 0 2px 2px 0; rotate: 45deg; translate: 0 -2px; transition: rotate var(--motion-fast) var(--motion-easing); }
.map-key[open] > .map-key__summary::after { rotate: 225deg; translate: 0 2px; }
.map-key__summary:focus-visible { outline: 3px solid ${color('focusRing')}; outline-offset: 2px; }
.map-key__list { list-style: none; margin: 0; padding: 0; }
.map-key__row { display: flex; align-items: center; gap: ${gap(3)}; min-height: 40px; border-top: ${HAIR};
  ${text('body')}; }
/* On the map's own ground, which is the same in both themes, like the map. */
.map-key__swatch { flex: none; border-radius: var(--radius-sm); background: var(--color-map-ground); }
.side-section__empty-state { border-top: ${HAIR}; }
.side-section__hint { ${text('body')}; color: ${color('textSecondary')}; margin: 0; }
.side-section__empty-state .ui-empty { padding: ${gap(4)} 0 ${gap(2)}; }
.your-name .form-plate { padding-top: ${gap(3)}; border-top: ${HAIR}; }
.rows { list-style: none; margin: 0; padding: 0; }
.rows > li { border-top: ${HAIR}; }
.row-item { display: flex; align-items: center; gap: ${gap(3)}; min-height: 64px; padding: ${gap(2)} 0; }
.row-item__text { flex: 1; min-width: 0; }
.row-item__title { ${text('label')}; font-weight: 750; margin: 0; }
.row-item__detail { ${text('caption')}; color: ${color('textSecondary')}; margin: 2px 0 0; }
.row-item__where { ${text('caption')}; font-weight: 600; color: ${color('textSecondary')}; white-space: nowrap; }
.row-link { display: flex; align-items: center; justify-content: space-between; gap: ${gap(3)}; min-height: ${TAP};
  padding: 0 ${gap(1)}; color: ${color('text')}; text-decoration: none; border-radius: var(--radius-sm); }
.row-link:hover { background: ${color('raised')}; }
.row-link__label { ${text('body')}; color: ${color('textSecondary')}; }
${SHELL_BARS} {
  .clubview { height: calc(100vh - ${PHONE_BARS}); height: calc(100dvh - ${PHONE_BARS}); }
}
${DESKTOP} {
  .clubview { grid-template-columns: minmax(0, 1fr) ${SHELL.sidePanelWidth}px; }
  .clubview > .clubview__map { position: relative; inset: auto; min-height: 0; }
}
`;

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
${SHELL_BARS} { .places__map { top: ${TOP_BAR}; } }
${DESKTOP} {
  .places { grid-template-columns: ${SHELL.sidePanelWidth}px minmax(0, 1fr);
    height: calc(100vh - ${SAFE_AREA.bottom}); height: calc(100dvh - ${SAFE_AREA.bottom}); }
  .places__list { min-height: 0; overflow-y: auto; padding: ${gap(6)} ${gap(6)} ${gap(8)}; border-right: ${HAIR}; }
  .places__map { order: 0; position: relative; top: auto; height: auto; min-height: 0; border-bottom: 0; }
}
.place-list { list-style: none; margin: 0 0 ${gap(8)}; padding: 0; }
.place-list > li + li { border-top: ${HAIR}; }
/* Under the map band, a row scrolled to from the map stops below it. */
.place-card { display: flex; align-items: center; gap: ${gap(3)}; box-sizing: border-box; width: 100%;
  min-height: 64px; margin: 0; padding: ${gap(2)} ${gap(2)}; border: 0; border-radius: var(--radius-sm);
  background: transparent; color: ${color('text')}; font: inherit; text-align: left; cursor: pointer;
  scroll-margin-top: calc(40dvh + ${TOP_BAR} + ${gap(2)}); }
${DESKTOP} { .place-card { scroll-margin-top: 0; } }
${SHORT} {
  .places { grid-template-columns: min(var(--map-chrome-sheet-side-width), 50%) minmax(0, 1fr);
    height: calc(100vh - ${PHONE_BARS}); height: calc(100dvh - ${PHONE_BARS}); }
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
.place__mark--area .plan__area { stroke-dasharray: 2 3; }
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

export const pagesCss = () =>
  [common, signin, clubview, besideMap, places, roster, qr, notFound, billing].join('\n');
