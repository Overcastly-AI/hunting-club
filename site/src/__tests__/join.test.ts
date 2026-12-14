// @vitest-environment jsdom
import { HERO_AERIAL } from '../images';
import { assets } from './fixtures';
import { channelSetWithKey, decodeJoinUrl, encodeJoinUrl, type JoinTarget } from '@huntclub/mesh';
import { renderJoin } from '../render';
import { showInvite } from '../join/show';
import {
  JOIN_HOOKS,
  JOIN_INVALID_HEADING,
  JOIN_QR_LABEL,
  JOIN_SHARE_REFS,
  JOIN_STATES,
} from '../join/states';
import { JOIN_BETA_LINK, JOIN_GENERIC_HEADING, JOIN_INVALID_NEXT_STEP } from '../pages/Join';
import { shareRefOf, withShareRef } from '@huntclub/shared/shareLinks';
import { CLUB_NAME_MAX } from '@huntclub/shared/limits';
import { JOIN_PAGE } from '../routes';
import { CONTACT_US, CTAS } from '../links';

const SCRIPT = '/assets/join-test.js';
const html = renderJoin(assets, SCRIPT);
const channelSet = channelSetWithKey(new Uint8Array(32).fill(9));
const TARGETS: JoinTarget[] = [
  { kind: 'party', partyId: 'p-3f9a' },
  { kind: 'club', clubId: 'club-1', inviteToken: 'ab'.repeat(32) },
];

/**
 * What a visitor never sees: a hidden state, a state holding its place (inert, drawn invisible)
 * and the heading's unseen copies that hold its height.
 */
const UNSEEN = '[hidden], [inert], .invisible';

/** The text a visitor sees: hidden states removed. */
function visibleText(root: HTMLElement): string {
  const copy = root.cloneNode(true) as HTMLElement;
  for (const el of copy.querySelectorAll(UNSEEN)) el.remove();
  return copy.textContent ?? '';
}

/** Loads the prerendered page, runs the script for this URL, and returns what shows. */
function open(href: string) {
  document.documentElement.innerHTML = html.replace(/^<!doctype html><html[^>]*>|<\/html>$/g, '');
  const state = showInvite(document, href);
  const visible = (el: Element) => !el.closest(UNSEEN);
  const openLink = document.querySelector<HTMLAnchorElement>(`[${JOIN_HOOKS.open}]`)!;
  return {
    state,
    heading: document.querySelector('h1')?.textContent,
    open: visible(openLink) ? openLink.getAttribute('href') : null,
    qr: document.querySelector(`[${JOIN_HOOKS.qr}] svg`),
    text: visibleText(document.body),
  };
}

describe('the /join page', () => {
  it('is noindex with no canonical, sends no referrer, and loads only its own scripts', () => {
    expect(html).toContain('<meta name="robots" content="noindex"/>');
    expect(html).toContain('<meta name="referrer" content="no-referrer"/>');
    expect(html).not.toContain('rel="canonical"');
    expect(html).toContain(`<title>${JOIN_PAGE.title}</title>`);
    // The header menu's (on every page), the visit count's (a bare count here: no referrer)
    // and the invite reader.
    expect(html.match(/<script[^>]*>/g)).toEqual([
      `<script type="module" src="${assets.menuScriptUrl}">`,
      `<script type="module" src="${assets.pageViewScriptUrl}">`,
      `<script type="module" src="${SCRIPT}">`,
    ]);
    // No third-party scripts, fonts, images or stylesheets.
    expect(html).not.toMatch(/(src|href)="(https?:)?\/\//);
  });

  it('never carries the home page aerial or the app captures', () => {
    expect(html).not.toContain(HERO_AERIAL.webp);
    expect(html).not.toContain('<img');
  });

  it('has the content for every state, with the general invite shown before the script runs', () => {
    document.documentElement.innerHTML = html.replace(/^<!doctype html><html[^>]*>|<\/html>$/g, '');
    const shownIn = [...document.querySelectorAll(`[${JOIN_HOOKS.state}]`)].flatMap((el) =>
      el.getAttribute(JOIN_HOOKS.state)!.split(' '),
    );
    for (const state of JOIN_STATES) expect(shownIn).toContain(state);
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
  });

  it('puts only the shown state in its one H1 (launch order S3), never every state run together', () => {
    document.documentElement.innerHTML = html.replace(/^<!doctype html><html[^>]*>|<\/html>$/g, '');
    const h1 = document.querySelector('h1')!;
    expect(h1.textContent).toBe(JOIN_GENERIC_HEADING);
    expect(h1.children).toHaveLength(0);
  });
});

describe('the /join script', () => {
  it.each(TARGETS)('shows a $kind invite, opens it in the app and draws its QR code', (target) => {
    const web = encodeJoinUrl({ channelSet, target }, { form: 'web' });
    const page = open(web);
    expect(page.state).toBe(target.kind);
    expect(page.heading).toBe(
      target.kind === 'club' ? 'Join your hunting club' : 'Hunt with your party',
    );
    expect(page.open).toBe(encodeJoinUrl({ channelSet, target }));
    expect(decodeJoinUrl(page.open!)).toEqual(decodeJoinUrl(web));
    expect(page.qr?.getAttribute('aria-label')).toBe(JOIN_QR_LABEL);
    // The invite (and its key) is never written into the page's text.
    expect(page.text).not.toContain(web.slice(web.indexOf('#') + 1));
    expect(page.text).not.toMatch(/not complete/);
  });

  it.each([
    ['an incomplete invite', 'https://example.com/join#cs=AAAA'],
    ['no invite at all', 'https://example.com/join'],
    ['a fragment that is not an invite', 'https://example.com/join#hello'],
  ])(
    'says %s is missing or invalid, with one next step, a contact link and no app link or QR',
    (_what, href) => {
      const page = open(href);
      expect(page.state).toBe('invalid');
      expect(page.heading).toBe(JOIN_INVALID_HEADING);
      expect(page.text).toContain(JOIN_INVALID_NEXT_STEP);
      expect(page.text).not.toMatch(/You're invited|Install the app/);
      expect(document.querySelector('[role="alert"]')?.closest(UNSEEN)).toBeNull();
      expect(page.open).toBeNull();
      expect(page.qr).toBeNull();
      // One next step, and the contact link (docs/SITE_BRIEF.md §4C): no other link or button.
      const visibleLinks = [...document.querySelectorAll('main a, main button')].filter(
        (el) => !el.closest(UNSEEN),
      );
      expect(visibleLinks.map((el) => [el.textContent, el.getAttribute('href')])).toEqual([
        [CONTACT_US.label, CONTACT_US.href],
      ]);
    },
  );
});

describe('the links from /join on to the site (B3)', () => {
  /** The hrefs of the page's links on to the site, shown or not. */
  const siteLinks = () =>
    [...document.querySelectorAll<HTMLAnchorElement>(`[${JOIN_HOOKS.site}]`)].map((a) =>
      a.getAttribute('href'),
    );

  it('go to the beta list tagged invite before the script runs', () => {
    document.documentElement.innerHTML = html.replace(/^<!doctype html><html[^>]*>|<\/html>$/g, '');
    expect(JOIN_BETA_LINK.href).toBe(withShareRef(CTAS.beta.href, 'invite'));
    expect(siteLinks().length).toBeGreaterThan(0);
    for (const href of siteLinks()) expect(href).toBe(JOIN_BETA_LINK.href);
  });

  it.each(TARGETS)("carry the $kind invite's tag and nothing from the invite itself", (target) => {
    const web = encodeJoinUrl({ channelSet, target }, { form: 'web' });
    open(web);
    const ref = JOIN_SHARE_REFS[target.kind];
    expect(ref).toBe(target.kind === 'party' ? 'party' : 'invite');
    const fragment = web.slice(web.indexOf('#') + 1);
    for (const href of siteLinks()) {
      expect(href).toBe(withShareRef(CTAS.beta.href, ref));
      expect(shareRefOf(new URL(href!, 'https://example.com').search)).toBe(ref);
      for (const [, value] of new URLSearchParams(fragment)) expect(href).not.toContain(value);
    }
  });

  it('keep one tag when the fragment changes again', () => {
    const party = encodeJoinUrl({ channelSet, target: TARGETS[0]! }, { form: 'web' });
    open(party);
    showInvite(document, encodeJoinUrl({ channelSet, target: TARGETS[1]! }, { form: 'web' }));
    for (const href of siteLinks()) expect(href).toBe(withShareRef(CTAS.beta.href, 'invite'));
  });
});

describe('the club name on /join', () => {
  const club = { kind: 'club', clubId: 'club-1', inviteToken: 'ab'.repeat(32) } as const;
  const linkFor = (clubName?: string) =>
    encodeJoinUrl(
      { channelSet, target: clubName === undefined ? club : { ...club, clubName } },
      { form: 'web' },
    );

  it('says "Join <club name>" when the link names the club', () => {
    const page = open(linkFor('Oak Ridge Hunt Club'));
    expect(page.state).toBe('club');
    expect(page.heading).toBe('Join Oak Ridge Hunt Club');
  });

  it('keeps the generic heading for an old link without the name', () => {
    expect(open(linkFor()).heading).toBe('Join your hunting club');
  });

  it('shows a malicious name as plain text, never as markup', () => {
    const evil = '<img src=x onerror="window.pwned=1"><b>Oak</b>';
    const page = open(linkFor(evil));
    expect(page.heading).toBe(`Join ${evil}`);
    const h1 = document.querySelector('h1')!;
    expect(h1.querySelector('img, b, script')).toBeNull();
    expect((window as unknown as { pwned?: number }).pwned).toBeUndefined();
  });

  it('ignores a name that is too long, and strips control characters', () => {
    const base = linkFor();
    expect(open(`${base}&name=${'x'.repeat(CLUB_NAME_MAX + 1)}`).heading).toBe(
      'Join your hunting club',
    );
    expect(open(`${base}&name=Oak%E2%80%AE%0ARidge`).heading).toBe('Join Oak Ridge');
  });
});

describe('the /join script when only the URL fragment changes', () => {
  const club = {
    kind: 'club',
    clubId: 'club-1',
    inviteToken: 'ab'.repeat(32),
    clubName: 'Oak Ridge Hunt Club',
  } as const;
  const valid = new URL(encodeJoinUrl({ channelSet, target: club }, { form: 'web' }));
  const hashChanged = () =>
    new Promise((done) => addEventListener('hashchange', done, { once: true }));

  it('shows the missing or invalid state when a valid link is edited to a bad one', async () => {
    document.documentElement.innerHTML = html.replace(/^<!doctype html><html[^>]*>|<\/html>$/g, '');
    history.replaceState(null, '', `/join${valid.hash}`);
    await import('../join/main'); // runs once for the loaded page, and listens for hash changes
    expect(visibleText(document.body)).toContain('Join Oak Ridge Hunt Club');
    expect(document.querySelector(`[${JOIN_HOOKS.qr}] svg`)).not.toBeNull();

    const changed = hashChanged();
    location.hash = '#cs=AAAA'; // the page is not reloaded
    await changed;
    const text = visibleText(document.body);
    expect(text).toContain(JOIN_INVALID_NEXT_STEP);
    expect(text).not.toContain('Oak Ridge');
    expect(document.querySelector(`[${JOIN_HOOKS.qr}] svg`)).toBeNull();
    expect(document.querySelector('h1')?.textContent).toBe(JOIN_INVALID_HEADING);
  });
});
