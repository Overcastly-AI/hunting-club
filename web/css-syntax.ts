// Build time only: reading CSS as css-subset.ts needs it (strings, comments, escapes and nested
// blocks), without a CSS parser dependency.

/** At-rules whose block holds rules, filtered one by one. */
const GROUPING = new Set(['layer', 'media', 'supports', 'container', 'scope', 'starting-style']);

export type CssNode =
  | { kind: 'text'; text: string }
  | { kind: 'rule'; prelude: string; body: string }
  | { kind: 'at'; name: string; prelude: string; body: string }
  | { kind: 'group'; prelude: string; children: CssNode[] };

/** Where the string, comment or escape starting at `i` ends (the index after it), else i. */
export function skipToken(css: string, i: number): number {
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
export function blockEnd(css: string, from: number, open = '{', close = '}'): number {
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

export function parse(css: string): CssNode[] {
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
export function splitTop(text: string, separator: string): string[] {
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
export const unescape = (ident: string) =>
  ident
    .replace(/\\([0-9a-fA-F]{1,6})\s?/g, (_, hex: string) =>
      String.fromCodePoint(parseInt(hex, 16)),
    )
    .replace(/\\(.)/g, '$1');

/** A CSS identifier, escapes and all. */
export const IDENT = /^(?:\\[0-9a-fA-F]{1,6}\s?|\\[^0-9a-fA-F]|[\w\u0080-￿-])+/;
