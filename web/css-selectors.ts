// Build time only: whether a selector can match a piece of markup as it stands before anything
// runs (css-subset.ts, which says what counts).
import { blockEnd, IDENT, skipToken, splitTop, unescape } from './css-syntax';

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

/** Pseudo-elements of controls and states the placeholder never draws. */
const NEVER_DRAWN = /^(placeholder|file-selector-button|backdrop|selection|-webkit-|-moz-)/;

/** Pseudo-classes whose argument is a selector list the element (or its subject) must match. */
const MATCHES_LIST = new Set(['is', 'where', 'has', 'matches', '-webkit-any']);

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

/**
 * Whether the pseudo-class or -element at `i` can match the markup, and where the selector goes
 * on after it (its argument included).
 */
function pseudoMatches(
  selector: string,
  i: number,
  markup: Markup,
): { matches: boolean; next: number } {
  const element = selector[i + 1] === ':';
  const at = i + (element ? 2 : 1);
  const name = (/^[\w-]+/.exec(selector.slice(at))?.[0] ?? '').toLowerCase();
  let next = at + name.length;
  let arg: string | undefined;
  if (selector[next] === '(') {
    const end = blockEnd(selector, next + 1, '(', ')');
    arg = selector.slice(next + 1, end);
    next = end + 1;
  }
  const needs = element ? undefined : NEEDS_ATTRIBUTE[name];
  const matches =
    !(element ? NEVER_DRAWN.test(name) : DYNAMIC.has(name)) &&
    !(needs && !markup.attributes.has(needs)) &&
    !(
      arg !== undefined &&
      MATCHES_LIST.has(name) &&
      !splitTop(arg, ',').some((s) => selectorMatches(s, markup))
    );
  return { matches, next };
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
      const pseudo = pseudoMatches(selector, i, markup);
      if (!pseudo.matches) return false;
      i = pseudo.next;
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
export const canMatch = (prelude: string, markup: Markup) =>
  splitTop(prelude, ',').some((selector) => selectorMatches(selector.trim(), markup));

/** A vendor pseudo-class or -element, which a browser that lacks it drops its whole list for. */
const VENDOR = /::?-(webkit|moz|ms)-/;

/**
 * `prelude`'s selectors that can match the markup (the rest never match it, so the rule draws
 * the same without them). A list naming a vendor pseudo is kept whole: a browser that does not
 * know it drops the whole rule, and without it would start applying the rest.
 */
export const matchingSelectors = (prelude: string, markup: Markup) =>
  VENDOR.test(prelude)
    ? prelude
    : splitTop(prelude, ',')
        .map((selector) => selector.trim())
        .filter((selector) => selectorMatches(selector, markup))
        .join(',');
