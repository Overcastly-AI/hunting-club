// Build time only: the part of a stylesheet that a piece of markup uses, for the first paint's
// own stylesheet (first-paint.ts). The app's built CSS (Tailwind's utilities, the UI kit and the
// token stylesheet) is read rule by rule; a style rule is kept when every class its selector
// names outside a parenthesis is in the markup (a rule naming a class the markup lacks can
// never match it); rules naming no class (the base layer's element rules, :root's tokens),
// @font-face, @keyframes, @property and statements are kept whole, and a grouping rule (@layer,
// @media, @supports, @container) keeps the rules inside it that are kept. Lenient by design: a
// rule that might match stays, so the subset draws the markup exactly as the whole sheet does.

/** At-rules whose block holds rules, filtered one by one; any other block is kept whole. */
const GROUPING = new Set(['layer', 'media', 'supports', 'container', 'scope', 'starting-style']);

type CssNode =
  | { kind: 'text'; text: string }
  | { kind: 'rule'; prelude: string; body: string }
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

/** The index of the `}` that closes the block opened just before `from`. */
function blockEnd(css: string, from: number): number {
  let depth = 1;
  for (let i = from; i < css.length;) {
    const skipped = skipToken(css, i);
    if (skipped !== i) {
      i = skipped;
      continue;
    }
    if (css[i] === '{') depth++;
    else if (css[i] === '}' && --depth === 0) return i;
    i++;
  }
  throw new Error('Unbalanced braces in the stylesheet');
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
          ? { kind: 'text', text: `${prelude}{${body}}` }
          : { kind: 'rule', prelude, body },
    );
    i = end + 1;
  }
  return nodes;
}

/** `prelude` with every (...) and [...] and string taken out, so only its own classes remain. */
function outsideBrackets(selector: string): string {
  let out = '';
  let depth = 0;
  for (let i = 0; i < selector.length;) {
    const c = selector[i]!;
    if (c === '\\') {
      if (depth === 0) out += selector.slice(i, i + 2);
      i += 2;
    } else if (c === '"' || c === "'") {
      i = skipToken(selector, i);
    } else {
      if (c === '(' || c === '[') depth++;
      else if ((c === ')' || c === ']') && depth > 0) depth--;
      else if (depth === 0) out += c;
      i++;
    }
  }
  return out;
}

/** A selector list's selectors, split at the commas outside brackets and strings. */
function selectors(prelude: string): string[] {
  const list: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < prelude.length;) {
    const c = prelude[i]!;
    const skipped = c === '\\' || c === '"' || c === "'" ? skipToken(prelude, i) : i;
    if (skipped !== i) {
      i = skipped;
      continue;
    }
    if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    else if (c === ',' && depth === 0) {
      list.push(prelude.slice(start, i));
      start = i + 1;
    }
    i++;
  }
  list.push(prelude.slice(start));
  return list;
}

const CLASS = /\.((?:\\[0-9a-fA-F]{1,6}\s?|\\[^0-9a-fA-F]|[\w\u0080-￿-])+)/g;

/** A CSS identifier as written in a selector, as the class attribute holds it. */
const unescape = (ident: string) =>
  ident
    .replace(/\\([0-9a-fA-F]{1,6})\s?/g, (_, hex: string) =>
      String.fromCodePoint(parseInt(hex, 16)),
    )
    .replace(/\\(.)/g, '$1');

/** Whether any selector in `prelude` can match markup holding only `classes`. */
function canMatch(prelude: string, classes: ReadonlySet<string>): boolean {
  return selectors(prelude).some((selector) =>
    [...outsideBrackets(selector).matchAll(CLASS)].every((m) => classes.has(unescape(m[1]!))),
  );
}

/** Whether markup holding only `classes` can use every style rule in `nodes`. */
function allUsed(nodes: readonly CssNode[], classes: ReadonlySet<string>): boolean {
  return nodes.every((node) =>
    node.kind === 'text'
      ? true
      : node.kind === 'rule'
        ? canMatch(node.prelude, classes)
        : allUsed(node.children, classes),
  );
}

function print(nodes: readonly CssNode[], classes: ReadonlySet<string>): string {
  let out = '';
  for (const node of nodes) {
    if (node.kind === 'text') out += node.text;
    else if (node.kind === 'rule') {
      if (canMatch(node.prelude, classes)) out += `${node.prelude}{${node.body}}`;
    } else {
      const inner = print(node.children, classes);
      // A group left with only space and comments is dropped.
      if (inner.replace(/\/\*[\s\S]*?\*\//g, '').trim()) out += `${node.prelude}{${inner}}`;
    }
  }
  return out;
}

/**
 * The rules of `css` that markup holding only `classes` can use (see the file's comment), and
 * whether that is all of them (`whole`: the subset stands for the stylesheet itself).
 */
export function subsetCss(
  css: string,
  classes: ReadonlySet<string>,
): { css: string; whole: boolean } {
  const nodes = parse(css);
  return { css: print(nodes, classes), whole: allUsed(nodes, classes) };
}

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&quot;': '"',
  '&#x27;': "'",
  '&#39;': "'",
  '&lt;': '<',
  '&gt;': '>',
};

/** Every class named in `html`'s class attributes (as React's static markup writes them). */
export function classesIn(html: string): Set<string> {
  const classes = new Set<string>();
  for (const [, value] of html.matchAll(/\sclass="([^"]*)"/g))
    for (const name of value!
      .replace(/&(?:amp|quot|#x27|#39|lt|gt);/g, (e) => ENTITIES[e]!)
      .split(/\s+/))
      if (name) classes.add(name);
  return classes;
}
