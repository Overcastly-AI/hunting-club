// Build time only: the part of the app's stylesheets that a piece of markup uses, for the first
// paint's own stylesheet (first-paint.ts). UI review 2026-12-09, round 4: the first cut kept
// every rule naming no class outside a bracket (Tailwind's group and peer variants, the base
// layer's element rules, every theme token), so the first paint's sheet was 48.8 KB (9.7 KB
// compressed) for a placeholder that uses a few hundred rules, and the first paint waited for it
// on slow 3G. Now the app's built CSS (Tailwind's utilities, the UI kit, the token stylesheet) is
// read rule by rule and a style rule is kept only when one of its selectors can match the
// markup as it stands before anything runs:
// - every class, element and attribute it names is in the markup, inside :is(), :where() and
//   :has() too (one selector of their list will do); :not() and the like never drop a rule;
//   attributes the scripts put on <html> (`rootAttributes`: the theme, the map style, which page)
//   always can;
// - no interaction state (:hover, :focus-visible, :checked, :open...) and no pseudo-element of a
//   control the placeholder never draws (::placeholder, ::file-selector-button, ::backdrop...).
// Then the custom properties (the theme's tokens, Tailwind's --tw-*), @property and @keyframes
// are kept only when a kept rule reads them (var(), an animation's name), following the tokens
// that read other tokens; @media print goes. @font-face and statements stay whole. A grouping
// rule (@layer, @media, @supports, @container) keeps the rules inside it that are kept. Lenient
// where it cannot tell: a rule that might match stays, so the subset draws the markup exactly as
// the whole sheets do.

/** At-rules whose block holds rules, filtered one by one. */
const GROUPING = new Set(['layer', 'media', 'supports', 'container', 'scope', 'starting-style']);

type CssNode =
  | { kind: 'text'; text: string }
  | { kind: 'rule'; prelude: string; body: string }
  | { kind: 'at'; name: string; prelude: string; body: string }
  | { kind: 'group'; prelude: string; children: CssNode[] };

/** Where the string, comment or escape starting at `i` ends (the index after it), else i. */
function skipToken(css: string, i: number): number {
  const c = css[i];
  if (c === '\\') return i + 2;
  if (c === '/' && css[i + 1] === '*') {
    const end = css.indexOf('*/', i + 2);
    return end < 0 ? css.length : end + 2;
  }
  if (c === '"' || c === "'") {
    let j = i + 1;
    while (j < css.length && css[j] !== c) j += css[j] === '\\' ? 2 : 1;
    return j + 1;
  }
  return i;
}

/** The index of the `}` (or `)`, `]`) that closes the block opened just before `from`. */
function blockEnd(css: string, from: number, open = '{', close = '}'): number {
  let depth = 1;
  for (let i = from; i < css.length;) {
    const skipped = skipToken(css, i);
    if (skipped !== i) {
      i = skipped;
      continue;
    }
    if (css[i] === open) depth++;
    else if (css[i] === close && --depth === 0) return i;
    i++;
  }
  throw new Error('Unbalanced brackets in the stylesheet');
}

function parse(css: string): CssNode[] {
  const nodes: CssNode[] = [];
  let i = 0;
  while (i < css.length) {
    // Space and comments before a rule stay as they are (the licence comment among them).
    const lead = i;
    while (/\s/.test(css[i] ?? '') || (css[i] === '/' && css[i + 1] === '*'))
      i = css[i] === '/' ? skipToken(css, i) : i + 1;
    if (i > lead) nodes.push({ kind: 'text', text: css.slice(lead, i) });
    if (i >= css.length) break;
    const start = i;
    // The prelude: up to the `{` that opens a block or the `;` that ends a statement.
    while (i < css.length && css[i] !== '{' && css[i] !== ';' && css[i] !== '}') {
      const skipped = skipToken(css, i);
      i = skipped !== i ? skipped : i + 1;
    }
    const prelude = css.slice(start, i).trim();
    if (i >= css.length || css[i] !== '{') {
      // A statement (`@layer a, b;`), a stray `}`, or the comments and space at the end.
      if (prelude || css[i] === ';') nodes.push({ kind: 'text', text: css.slice(start, i + 1) });
      i++;
      continue;
    }
    const end = blockEnd(css, i + 1);
    const body = css.slice(i + 1, end);
    const at = /^@([\w-]+)/.exec(prelude);
    nodes.push(
      at && GROUPING.has(at[1]!)
        ? { kind: 'group', prelude, children: parse(body) }
        : at
          ? { kind: 'at', name: at[1]!, prelude, body }
          : { kind: 'rule', prelude, body },
    );
    i = end + 1;
  }
  return nodes;
}

/** A list's items (selectors, declarations), split at `separator` outside brackets and strings. */
function splitTop(text: string, separator: string): string[] {
  const list: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length;) {
    const c = text[i]!;
    const skipped = c === '\\' || c === '"' || c === "'" ? skipToken(text, i) : i;
    if (skipped !== i) {
      i = skipped;
      continue;
    }
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') depth--;
    else if (c === separator && depth === 0) {
      list.push(text.slice(start, i));
      start = i + 1;
    }
    i++;
  }
  list.push(text.slice(start));
  return list;
}

/** A CSS identifier as written in a selector, as the markup's attributes hold it. */
const unescape = (ident: string) =>
  ident
    .replace(/\\([0-9a-fA-F]{1,6})\s?/g, (_, hex: string) =>
      String.fromCodePoint(parseInt(hex, 16)),
    )
    .replace(/\\(.)/g, '$1');

/** What the markup holds, as a selector can ask for it. */
export interface Markup {
  classes: ReadonlySet<string>;
  tags: ReadonlySet<string>;
  /** Each attribute's name and the values it takes. */
  attributes: ReadonlyMap<string, ReadonlySet<string>>;
  /** Attributes a script may set on <html> before the first paint: any value matches. */
  rootAttributes: ReadonlySet<string>;
}

/** Interaction states: the first paint is drawn before anyone can hover, focus or check it. */
const DYNAMIC = new Set([
  'hover',
  'focus',
  'focus-visible',
  'focus-within',
  'active',
  'checked',
  'indeterminate',
  'open',
  'popover-open',
  'target',
  'autofill',
  'invalid',
  'user-invalid',
  'placeholder-shown',
  'modal',
  'fullscreen',
]);

/** Pseudo-classes that match only when the markup carries this attribute. */
const NEEDS_ATTRIBUTE: Record<string, string> = { disabled: 'disabled', required: 'required' };

/**
 * Properties that never change a still picture: motion between states, the pointer, focus
 * outlines (the first paint has no focus). Their declarations go, and the tokens only they read.
 */
const NOT_DRAWN =
  /^(transition|transition-[\w-]+|cursor|outline|outline-[\w-]+|user-select|-webkit-user-select|will-change|touch-action|-webkit-tap-highlight-color|scroll-[\w-]+|overscroll-behavior[\w-]*)$/;

/** Pseudo-elements of controls and states the placeholder never draws. */
const NEVER_DRAWN = /^(placeholder|file-selector-button|backdrop|selection|-webkit-|-moz-)/;

/** Pseudo-classes whose argument is a selector list the element (or its subject) must match. */
const MATCHES_LIST = new Set(['is', 'where', 'has', 'matches', '-webkit-any']);

const IDENT = /^(?:\\[0-9a-fA-F]{1,6}\s?|\\[^0-9a-fA-F]|[\w\u0080-￿-])+/;

/** Whether `[attr op value]`'s inside can match the markup. */
function attributeMatches(inside: string, markup: Markup): boolean {
  const m =
    /^\s*([\w-]+)\s*(?:([~|^$*]?=)\s*(?:"((?:\\.|[^"])*)"|'((?:\\.|[^'])*)'|([^\s\]]+))\s*(?:[is])?)?\s*$/.exec(
      inside,
    );
  if (!m) return true;
  const name = m[1]!.toLowerCase();
  if (markup.rootAttributes.has(name)) return true;
  const values = markup.attributes.get(name);
  if (!values) return false;
  const value = unescape(m[3] ?? m[4] ?? m[5] ?? '');
  if (m[2] === '=') return values.has(value);
  if (m[2] === '~=') return [...values].some((v) => v.split(/\s+/).includes(value));
  return true;
}

/** Whether one complex selector can match the markup (see the file's comment). */
function selectorMatches(selector: string, markup: Markup): boolean {
  let compoundStart = true;
  for (let i = 0; i < selector.length;) {
    const c = selector[i]!;
    if (/[\s>+~,]/.test(c)) {
      compoundStart = true;
      i++;
      continue;
    }
    if (c === '"' || c === "'") {
      i = skipToken(selector, i);
      continue;
    }
    if (c === '.') {
      const ident = IDENT.exec(selector.slice(i + 1))?.[0] ?? '';
      if (!markup.classes.has(unescape(ident))) return false;
      i += 1 + ident.length;
    } else if (c === '#') {
      i += 1 + (IDENT.exec(selector.slice(i + 1))?.[0].length ?? 0);
    } else if (c === '[') {
      const end = blockEnd(selector, i + 1, '[', ']');
      if (!attributeMatches(selector.slice(i + 1, end), markup)) return false;
      i = end + 1;
    } else if (c === ':') {
      const element = selector[i + 1] === ':';
      const at = i + (element ? 2 : 1);
      const name = (/^[\w-]+/.exec(selector.slice(at))?.[0] ?? '').toLowerCase();
      i = at + name.length;
      let arg: string | undefined;
      if (selector[i] === '(') {
        const end = blockEnd(selector, i + 1, '(', ')');
        arg = selector.slice(i + 1, end);
        i = end + 1;
      }
      if (element ? NEVER_DRAWN.test(name) : DYNAMIC.has(name)) return false;
      const needs = element ? undefined : NEEDS_ATTRIBUTE[name];
      if (needs && !markup.attributes.has(needs)) return false;
      if (
        arg !== undefined &&
        MATCHES_LIST.has(name) &&
        !splitTop(arg, ',').some((s) => selectorMatches(s, markup))
      )
        return false;
    } else if (compoundStart && /[a-zA-Z]/.test(c)) {
      const tag = IDENT.exec(selector.slice(i))![0];
      if (!markup.tags.has(tag.toLowerCase())) return false;
      i += tag.length;
    } else i++;
    compoundStart = false;
  }
  return true;
}

/** Whether any selector in `prelude` can match the markup. */
const canMatch = (prelude: string, markup: Markup) =>
  splitTop(prelude, ',').some((selector) => selectorMatches(selector.trim(), markup));

/** A vendor pseudo-class or -element, which a browser that lacks it drops its whole list for. */
const VENDOR = /::?-(webkit|moz|ms)-/;

/**
 * `prelude`'s selectors that can match the markup (the rest never match it, so the rule draws
 * the same without them). A list naming a vendor pseudo is kept whole: a browser that does not
 * know it drops the whole rule, and without it would start applying the rest.
 */
const matchingSelectors = (prelude: string, markup: Markup) =>
  VENDOR.test(prelude)
    ? prelude
    : splitTop(prelude, ',')
        .map((selector) => selector.trim())
        .filter((selector) => selectorMatches(selector, markup))
        .join(',');

/** `prelude` with each class `names` has by its short name (outside strings and brackets). */
function renamed(prelude: string, names: ReadonlyMap<string, string>): string {
  if (!names.size) return prelude;
  let out = '';
  for (let i = 0; i < prelude.length;) {
    const c = prelude[i]!;
    if (c === '"' || c === "'" || c === '\\') {
      const end = skipToken(prelude, i);
      out += prelude.slice(i, end);
      i = end;
    } else if (c === '[') {
      const end = blockEnd(prelude, i + 1, '[', ']') + 1;
      out += prelude.slice(i, end);
      i = end;
    } else if (c === '.') {
      const ident = IDENT.exec(prelude.slice(i + 1))?.[0] ?? '';
      out += `.${names.get(unescape(ident)) ?? ident}`;
      i += 1 + ident.length;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

/** A declaration's custom property name (`--x: …`), if it sets one. */
const customName = (decl: string) => /^\s*(--[\w-]+)\s*:/.exec(decl)?.[1];

/** A declaration's property, lower case (`margin-top`, `--x`). */
const propertyOf = (decl: string) => /^\s*([\w-]+)\s*:/.exec(decl)?.[1]?.toLowerCase();

/** A declaration that draws something (not empty, not motion or the pointer: NOT_DRAWN). */
const draws = (decl: string) => {
  const property = propertyOf(decl);
  return decl.trim() !== '' && !(property && NOT_DRAWN.test(property));
};

/** A declaration without the space around it and its colon (`a: b` as `a:b`). */
const tight = (decl: string) => decl.trim().replace(/^([\w-]+)\s*:\s*/, '$1:');

/** Every custom property a value reads (`var(--x…)`). */
const varsIn = (text: string) => [...text.matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1]!);

/** A @keyframes or @property rule's name. */
const atName = (prelude: string) => prelude.replace(/^@[\w-]+\s+/, '').trim();

/** Every kept style rule's declarations, for the custom properties and keyframes they read. */
function keptDeclarations(nodes: readonly CssNode[], markup: Markup, out: string[] = []) {
  for (const node of nodes) {
    if (node.kind === 'rule' && canMatch(node.prelude, markup))
      out.push(...splitTop(node.body, ';').filter(draws));
    else if (node.kind === 'group' && !isPrint(node.prelude))
      keptDeclarations(node.children, markup, out);
  }
  return out;
}

const isPrint = (prelude: string) => /^@media\s+print\b/.test(prelude);

/**
 * What the kept rules read: the custom properties (following the ones that read others), and
 * the words of every value (keyframes' names among them).
 */
function readsOf(declarations: readonly string[]) {
  const set = new Map<string, string[]>();
  const plain: string[] = [];
  for (const decl of declarations) {
    const name = customName(decl);
    if (name) set.set(name, [...(set.get(name) ?? []), decl]);
    else plain.push(decl);
  }
  const vars = new Set(plain.flatMap(varsIn));
  for (let grew = true; grew;) {
    grew = false;
    for (const name of [...vars])
      for (const decl of set.get(name) ?? [])
        for (const v of varsIn(decl))
          if (!vars.has(v)) {
            vars.add(v);
            grew = true;
          }
  }
  const words = new Set(
    [...plain, ...[...set].filter(([name]) => vars.has(name)).flatMap(([, decls]) => decls)]
      .join(' ')
      .split(/[^\w-]+/),
  );
  return { vars, words };
}

/** A rule's body with what never draws and the custom properties nothing reads left out. */
function prunedBody(body: string, vars: ReadonlySet<string>): string {
  if (body.includes('{')) return body;
  return splitTop(body, ';')
    .filter((decl) => {
      const name = customName(decl);
      return draws(decl) && (!name || vars.has(name));
    })
    .map(tight)
    .join(';');
}

interface Printed {
  css: string;
  /** Something was left out. */
  dropped: boolean;
}

function print(
  nodes: readonly CssNode[],
  markup: Markup,
  reads: ReturnType<typeof readsOf>,
  names: ReadonlyMap<string, string>,
): Printed {
  let css = '';
  let dropped = false;
  for (const node of nodes) {
    if (node.kind === 'text') css += node.text.trim() ? node.text : '';
    else if (node.kind === 'rule') {
      const matches = canMatch(node.prelude, markup);
      const prelude = matches ? renamed(matchingSelectors(node.prelude, markup), names) : '';
      const body = matches ? prunedBody(node.body, reads.vars) : '';
      if (body) css += `${prelude}{${body}}`;
      const declarations = (text: string) => splitTop(text, ';').filter((d) => d.trim()).length;
      if (!matches || declarations(body) < declarations(node.body)) dropped = true;
      if (prelude !== node.prelude.trim()) dropped = true;
    } else if (node.kind === 'at') {
      const keep =
        node.name === 'property'
          ? reads.vars.has(atName(node.prelude))
          : node.name === 'keyframes' || node.name.endsWith('-keyframes')
            ? reads.words.has(atName(node.prelude))
            : true;
      // A face's or a property's declarations without the space around them (a keyframes
      // block, which holds blocks, as it is).
      const body = node.body.includes('{')
        ? node.body
        : splitTop(node.body, ';')
            .filter((decl) => decl.trim())
            .map(tight)
            .join(';');
      if (keep) css += `${node.prelude}{${body}}`;
      else dropped = true;
    } else {
      const inner = isPrint(node.prelude)
        ? { css: '', dropped: true }
        : print(node.children, markup, reads, names);
      dropped ||= inner.dropped;
      // A group left with only space and comments is dropped.
      if (inner.css.replace(/\/\*[\s\S]*?\*\//g, '').trim()) css += `${node.prelude}{${inner.css}}`;
    }
  }
  return { css, dropped };
}

/**
 * The rules of each of `sheets` that `markup` can use (see the file's comment), and whether that
 * is all of a sheet (`whole`: the subset stands for the stylesheet itself). The sheets are read
 * together: a token one defines is kept when a rule another keeps reads it. With `names`
 * (shortClassNames), each class the markup has goes by its short name (a sheet renamed is never
 * whole: the app's own markup keeps the long names).
 */
export function subsetCss(
  sheets: readonly string[],
  markup: Markup,
  names: ReadonlyMap<string, string> = new Map(),
): { css: string[]; whole: boolean[] } {
  const parsed = sheets.map(parse);
  const reads = readsOf(parsed.flatMap((nodes) => keptDeclarations(nodes, markup)));
  const printed = parsed.map((nodes) => print(nodes, markup, reads, names));
  return { css: printed.map((p) => p.css), whole: printed.map((p) => !p.dropped) };
}

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&quot;': '"',
  '&#x27;': "'",
  '&#39;': "'",
  '&lt;': '<',
  '&gt;': '>',
};

const decode = (text: string) =>
  text.replace(/&(?:amp|quot|#x27|#39|lt|gt);/g, (e) => ENTITIES[e]!);

/**
 * What React's static markup `html` holds: its classes, elements and attributes (entities
 * decoded), with <html>, <head> and <body> around it and `rootAttributes` on <html>.
 */
export function markupOf(html: string, rootAttributes: readonly string[] = []): Markup {
  const classes = new Set<string>();
  const tags = new Set(['html', 'head', 'body']);
  const attributes = new Map<string, Set<string>>();
  for (const [, tag, rest] of html.matchAll(/<([a-zA-Z][\w-]*)([^>]*)>/g)) {
    tags.add(tag!.toLowerCase());
    for (const [, name, value = ''] of rest!.matchAll(/\s([^\s=/>]+)(?:="([^"]*)")?/g)) {
      const key = name!.toLowerCase();
      const decoded = decode(value);
      if (!attributes.has(key)) attributes.set(key, new Set());
      attributes.get(key)!.add(decoded);
      if (key === 'class') for (const c of decoded.split(/\s+/)) if (c) classes.add(c);
    }
  }
  return {
    classes,
    tags,
    attributes,
    rootAttributes: new Set(rootAttributes.map((a) => a.toLowerCase())),
  };
}

/** The `n`th short class name: a, b, … z, aa, ab, … (letters only, never a utility's name). */
function shortName(n: number): string {
  let name = '';
  for (let i = n + 1; i > 0; i = Math.floor((i - 1) / 26))
    name = String.fromCharCode(97 + ((i - 1) % 26)) + name;
  return name;
}

/**
 * Short names for the classes `html` holds, the most used shortest (UI review 2026-12-09, round
 * 4: the first paint's markup and stylesheet are on the slow-3G critical path, and their long
 * utility names are most of their bytes). A class a sheet's `[class…=…]` selector could look for
 * keeps its name (`sheets`), so those selectors match as they did.
 */
export function shortClassNames(html: string, sheets: readonly string[]): Map<string, string> {
  const looks = sheets.flatMap((sheet) =>
    [...sheet.matchAll(/\[\s*class\s*[~|^$*]?=\s*["']?([^"'\]\s]+)/g)].map((m) => m[1]!),
  );
  const counts = new Map<string, number>();
  for (const [, list] of html.matchAll(/\sclass="([^"]*)"/g))
    for (const c of decode(list!).split(/\s+/))
      if (c && !looks.some((look) => c.includes(look))) counts.set(c, (counts.get(c) ?? 0) + 1);
  const used = new Set(counts.keys());
  const names = new Map<string, string>();
  let n = 0;
  for (const [c] of [...counts].sort((a, b) => b[1] - a[1])) {
    let name = shortName(n++);
    // Never a name the markup already has.
    while (used.has(name)) name = shortName(n++);
    names.set(c, name);
  }
  return names;
}

/** `html` with each class `names` has by its short name. */
export const renameClasses = (html: string, names: ReadonlyMap<string, string>) =>
  html.replace(
    /(\sclass=")([^"]*)"/g,
    (_, start: string, list: string) =>
      `${start}${decode(list)
        .split(/\s+/)
        .filter(Boolean)
        .map((c) => names.get(c) ?? c)
        .join(' ')
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')}"`,
  );
