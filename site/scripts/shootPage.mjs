// The page side of site/scripts/shoot.mjs: loading a page, the CSP watch, and the touch check that
// runs in the page (passed to page.evaluate, so it uses nothing from this module).
/** Records every CSP violation a page reports. */
export const CSP_WATCH = `window.__csp = []; document.addEventListener('securitypolicyviolation',
  (e) => window.__csp.push(e.violatedDirective + ' ' + (e.blockedURI || 'inline')));`;

/** Opens a path of the site served at `origin`, once its fonts are in. */
export const pageOpener = (origin) => async (page, path) => {
  await page.goto(origin + path, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
};

/** Loads the lazy pictures below the fold (for a whole-page shot), then back to the top. */
export async function loadAll(page) {
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += innerHeight / 2) {
      scrollTo(0, y);
      await new Promise((ok) => setTimeout(ok, 50));
    }
    scrollTo(0, 0);
  });
  await page.waitForLoadState('networkidle');
}

/**
 * Every link, button and summary outside a sentence under the tap target (its own box, or the
 * kit's `hit` area), and every text under the minimum size, on a coarse pointer.
 */
export const touchProblems = ([minTap, minText]) => {
  const out = [];
  const coarse = matchMedia('(pointer: coarse)').matches;
  if (!coarse) out.push('no coarse pointer in the touch context');
  for (const el of document.querySelectorAll('a, button, summary')) {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || el.closest('p, dd') || el.closest('dialog:not([open])')) continue;
    if (getComputedStyle(el).position === 'absolute' && el.matches('.sr-only')) continue;
    const after = getComputedStyle(el, '::after');
    const hit = after.content !== 'none' && after.position === 'absolute';
    const w = hit ? Math.max(r.width, parseFloat(after.width)) : r.width;
    const h = hit ? Math.max(r.height, parseFloat(after.height)) : r.height;
    if (w < minTap || h < minTap)
      out.push(
        `${el.textContent.trim() || el.getAttribute('aria-label')}: ${Math.round(w)} x ${Math.round(h)}`,
      );
  }
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const parent = n.parentElement;
    if (!n.textContent.trim() || !parent || !parent.getClientRects().length) continue;
    const size = parseFloat(getComputedStyle(parent).fontSize);
    if (size < minText) out.push(`text "${n.textContent.trim().slice(0, 30)}" at ${size} px`);
  }
  return out;
};
