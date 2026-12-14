// Checks of My club's map: names clear of stands, an editor filling the open map, Layers in view,
// the pill's card on one line, Show more's fields in sight, the sheet keeping the map's view.
import { EDIT_PADDING, FOOTER_ROW } from '@huntclub/design';
import { APP_LABELS, OVERLAY_LAYERS } from '@huntclub/shared';
import { VIEW_ZOOM } from '../../src/map/plan';
import { slot } from '../../src/map/slots';
import { BOX_JS, CLUB_MAP, type PageBox, STAND_BUTTON, ZOOM_JS } from './selectors';
import { type Page } from './types';

/**
 * Names never get in a stand's way (docs/DESIGN.md "Map chrome" 8): no zone name is the top
 * element at a stand's middle, so a tap there is the stand's, and no stand marker covers an
 * zone name, so a name that shows can be read.
 */
export const labelChecks = async (page: Page, label: string, problems: string[]) => {
  const found = await page.evaluate<string[]>(
    `(() => {
      const out = [];
      const stands = [...document.querySelectorAll('${STAND_BUTTON}')];
      const name = (s) => s.getAttribute('aria-label').split(',')[0];
      for (const s of stands) {
        const r = s.querySelector('${slot('standHit')}').getBoundingClientRect();
        const x = r.left + r.width / 2, y = r.top + r.height / 2;
        if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
        const top = document.elementFromPoint(x, y);
        if (top && top.closest('${slot('zoneButton')}')) out.push('a tap on ' + name(s) + ' lands on a zone name');
      }
      const boxes = stands.map((s) => [name(s), s.querySelector('${slot('standBox')}').getBoundingClientRect()]);
      for (const t of document.querySelectorAll('${slot('zoneLabel')}')) {
        const a = t.getBoundingClientRect();
        for (const [n, b] of boxes)
          if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)
            out.push('the ' + n + ' marker covers "' + t.textContent + '"');
      }
      return out;
    })()`,
  );
  for (const f of found) problems.push(`${label}: ${f}`);
};

export const fillReport: string[] = [];

/**
 * An editor opened (UAT 11-28, 12-02): the property (a zone's editor: the zone) fills the map left open (beside a side sheet, or
 * above a bottom sheet, under the pill, above the footer line's row: #368 keeps the corner handles
 * off the scale bar and credit), less the editor's padding (EDIT_PADDING) all round: at
 * least 95% of that width or height, and inside it. No two corner handles overlap.
 */
export const fillsOpenMap = async (page: Page, label: string, problems: string[]) => {
  const { open, line, dots } = await openMapAndLine(page);
  if (!line) return void problems.push(`${label}: no property line on the map`);
  const share = Math.max(
    (line.right - line.left) / (open.right - open.left - 2 * EDIT_PADDING),
    (line.bottom - line.top) / (open.bottom - open.top - 2 * EDIT_PADDING),
  );
  // A small zone on a big map stops at the deepest zoom (VIEW_ZOOM.max): as large as it goes.
  const deepest = Number(await page.evaluate<string>(ZOOM_JS)) >= VIEW_ZOOM.max - 1e-6;
  fillReport.push(
    `${label}: the property is ${Math.round(line.right - line.left)} x ${Math.round(line.bottom - line.top)} px, ${Math.round(share * 100)}% of the open map inside its padding (${Math.round(open.right - open.left)} x ${Math.round(open.bottom - open.top)})${deepest ? ', at the deepest zoom' : ''}`,
  );
  if (share < 0.95 && !deepest)
    problems.push(`${label}: the property fills only ${Math.round(share * 100)}% of the open map`);
  const slack = 4; // the line's own stroke
  if (
    line.left < open.left - slack ||
    line.right > open.right + slack ||
    line.top < open.top - slack ||
    line.bottom > open.bottom + slack
  )
    problems.push(`${label}: the property runs under the chrome ${JSON.stringify({ line, open })}`);
  for (const [i, a] of dots.entries())
    for (const b of dots.slice(i + 1))
      if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)
        problems.push(`${label}: two corner handles overlap`);
};

/**
 * The map left open by the chrome, the edited shape's (or the property line's) box and every
 * corner handle's, in page px.
 */
const openMapAndLine = (page: Page) =>
  page.evaluate<{ open: PageBox; line: PageBox | null; dots: PageBox[] }>(
    `(() => { ${BOX_JS}
      const map = box(document.querySelector('${CLUB_MAP}'));
      const open = { ...map };
      const sheet = document.querySelector('${slot('sheet')}');
      // The footer line's row (FOOTER_ROW: scale bar and credit) sits on the map's bottom, or rides
      // a bottom sheet's top: an editor keeps its pad above it as below the pill (#368,
      // openMapInsets' handles), so the open map ends at the row's top.
      let floor = map.bottom;
      if (sheet) { const s = box(sheet);
        if (s.right < map.right - 1) open.left = Math.max(open.left, s.right); else floor = Math.min(floor, s.top); }
      open.bottom = Math.min(open.bottom, floor - ${FOOTER_ROW});
      const pill = document.querySelector('${slot('pill')}, ${slot('editPill')}');
      if (pill) { const p = box(pill); if (p.right > open.left && p.left < open.right) open.top = Math.max(open.top, p.bottom); }
      // The shape being edited (its corners' middles: a zone, or the line), else the property line.
      const corners = [...document.querySelectorAll('${slot('drawDot')}')].map(box)
        .map((d) => { const x = (d.left + d.right) / 2, y = (d.top + d.bottom) / 2; return { left: x, right: x, top: y, bottom: y }; });
      const drawnLine = drawn(document.querySelector('${CLUB_MAP}'), 'data-line');
      const lines = corners.length ? corners : drawnLine ? [drawnLine] : [];
      const line = lines.length ? { left: Math.min(...lines.map((l) => l.left)), top: Math.min(...lines.map((l) => l.top)),
        right: Math.max(...lines.map((l) => l.right)), bottom: Math.max(...lines.map((l) => l.bottom)) } : null;
      return { open, line, dots: [...document.querySelectorAll('${slot('drawDot')}')].map(box) };
    })()`,
  );

/**
 * Layers (UAT 11-28): the popover lies inside the map and off the sheet (on a phone, a short
 * sheet: inside the window), and the Club zones switch is whole, on screen and on top once Layers
 * is scrolled to it (the catalog's rows run past its height, and it scrolls). Every basemap
 * thumbnail and every switch sits whole inside the panel's width (UI Director 12-06: at 1280 the
 * toggles and the Aerial tile were cut off on the right). Fit property is a map control, not in
 * Layers. The switch is found by its name.
 */
export const layersInView = async (page: Page, label: string, problems: string[]) => {
  const found = await page.evaluate<string[]>(
    `(() => { ${BOX_JS}
      const out = [];
      const view = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
      const panel = document.querySelector('${slot('layers')}');
      if (!panel) return ['Layers is not open'];
      const asSheet = panel.matches('dialog');
      const map = asSheet ? view : box(document.querySelector('${CLUB_MAP}'));
      const p = box(panel);
      if (!inside(p, map)) out.push('the Layers panel runs off the map ' + JSON.stringify({ p, map }));
      const sheet = document.querySelector('${slot('sheet')}');
      if (sheet && !asSheet && meets(p, box(sheet))) out.push('the sheet covers the Layers panel');
      if ([...panel.querySelectorAll('button')].some((b) => b.textContent.trim() === ${JSON.stringify(APP_LABELS.fitProperty)}))
        out.push('Fit property is in Layers, not on the map controls');
      if (!document.querySelector('${slot('controls')} [aria-label=${JSON.stringify(APP_LABELS.fitProperty)}]'))
        out.push('Fit property is missing from the map controls');
      for (const el of panel.querySelectorAll('${slot('basemapThumb')}, [role="switch"]')) {
        const b = box(el);
        if (b.left < p.left - 0.5 || b.right > p.right + 0.5)
          out.push('cut off on the side of Layers: ' + (el.getAttribute('aria-label') || 'a basemap thumbnail') + ' ' + JSON.stringify({ b, p }));
      }
      const zones = panel.querySelector('[role="switch"][aria-label=${JSON.stringify(OVERLAY_LAYERS.areas.label)}]');
      // Where Layers scrolls, put back once measured (the shot shows it as it opened).
      const scrolls = [panel, ...panel.querySelectorAll('*')].map((el) => [el, el.scrollTop]);
      for (const [name, el] of [['the Club zones switch', zones]]) {
        if (!el) { out.push(name + ' is missing'); continue; }
        el.scrollIntoView({ block: 'nearest' });
        const b = box(el);
        if (!inside(b, map) || !inside(b, view)) out.push(name + ' is cut off ' + JSON.stringify(b));
        const hit = document.elementFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2);
        if (!hit || !el.contains(hit)) out.push(name + ' is under something');
      }
      for (const [el, top] of scrolls) el.scrollTop = top;
      return out;
    })()`,
  );
  for (const f of found) problems.push(`${label}: ${f}`);
};

/** The pill's card (UI Director 11-29): every label and time whole on one line, on the map. */
export const pillCardOneLine = async (page: Page, label: string, problems: string[]) => {
  const found = await page.evaluate<string[]>(
    `(() => { ${BOX_JS}
      const out = [];
      const card = document.querySelector('${slot('conditions')}');
      if (!card) return ['the card is not open'];
      if (!inside(box(card), box(document.querySelector('${CLUB_MAP}')))) out.push('the card runs off the map');
      for (const el of card.querySelectorAll('li > span'))
        if (el.scrollWidth > el.clientWidth + 1 || el.getClientRects().length > 1)
          out.push('"' + el.textContent + '" does not fit on one line');
      return out;
    })()`,
  );
  for (const f of found) problems.push(`${label}: ${f}`);
};

/**
 * The pill's card open (UAT 12-02): Layers and Find me stay on top and in reach, the card to the
 * stack's left, as the app's is.
 */
export const stackReachable = async (page: Page, label: string, problems: string[]) => {
  const found = await page.evaluate<string[]>(
    `(() => { ${BOX_JS}
      const out = [];
      const card = document.querySelector('${slot('conditions')}');
      for (const name of ['Layers', 'Find me']) {
        const el = document.querySelector('${slot('controls')} [aria-label="' + name + '"]');
        if (!el) { out.push(name + ' is missing'); continue; }
        const b = box(el);
        if (card && meets(box(card), b)) out.push('the card covers ' + name);
        const hit = document.elementFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2);
        if (!hit || !el.contains(hit)) out.push(name + ' is under something');
      }
      return out;
    })()`,
  );
  for (const f of found) problems.push(`${label}: ${f}`);
};
/** Every check of the open pill card. */
export const pillCardChecks = async (page: Page, label: string, problems: string[]) => {
  await pillCardOneLine(page, label, problems);
  await stackReachable(page, label, problems);
};

/** Show more while placing a stand (UAT 11-28): the panel's top, Stand name and Type in sight. */
export const standFieldsInView = async (page: Page, label: string, problems: string[]) => {
  const found = await page.evaluate<string[]>(
    `(() => { ${BOX_JS}
      const out = [];
      const body = document.querySelector('${slot('sheetBody')}');
      if (!body) return out; // a desktop: the fields are in the panel
      if (body.scrollTop > 0) out.push('the sheet opened scrolled down by ' + body.scrollTop + 'px');
      const view = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
      for (const name of ['Stand name', 'Type']) {
        const el = [...body.querySelectorAll('${slot('drawFields')} label')].find((l) => l.textContent.trim().startsWith(name));
        if (!el) { out.push(name + ' is missing'); continue; }
        const b = box(el);
        if (!inside(b, box(body)) || !inside(b, view)) out.push('the "' + name + '" label is out of sight');
      }
      return out;
    })()`,
  );
  for (const f of found) problems.push(`${label}: ${f}`);
};

/** The sheet rose (UAT 11-28): the map kept its view, never zooming out. */
export const sheetKeepsView = async (page: Page, label: string, problems: string[]) => {
  const [before, after] = await page.evaluate<[string, string]>(`[window.__zoom, ${ZOOM_JS}]`);
  if (before !== after)
    problems.push(`${label}: raising the sheet moved the map (zoom ${before} → ${after})`);
};
