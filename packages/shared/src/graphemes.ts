/**
 * Text split into what a person sees as one character (grapheme clusters), so shortening a text
 * never leaves half an emoji or an accent without its letter. Intl.Segmenter where the JavaScript
 * engine has it; otherwise (Hermes builds without it, on iOS and Android alike) a fallback that
 * keeps together what our users type: combining marks and variation selectors, emoji joined
 * with a zero-width joiner, skin tones, flags (regional indicator pairs) and tag sequences.
 */

/** Code points that belong to the character before them. */
const EXTENDS = /^[\p{M}‍\u{1F3FB}-\u{1F3FF}\u{E0020}-\u{E007F}]$/u;
/** One half of a flag. */
const REGIONAL_INDICATOR = /^[\u{1F1E6}-\u{1F1FF}]$/u;
const ZERO_WIDTH_JOINER = '‍';

/** True when `cluster` is a lone flag half, waiting for its pair. */
const isLoneRegionalIndicator = (cluster: string): boolean =>
  REGIONAL_INDICATOR.test(cluster) && [...cluster].length === 1;

function fallbackGraphemes(text: string): string[] {
  const out: string[] = [];
  let joined = false;
  for (const codePoint of text) {
    const last = out.at(-1);
    const extendsLast =
      last !== undefined &&
      (joined ||
        EXTENDS.test(codePoint) ||
        (REGIONAL_INDICATOR.test(codePoint) && isLoneRegionalIndicator(last)));
    if (extendsLast) out[out.length - 1] = last + codePoint;
    else out.push(codePoint);
    joined = codePoint === ZERO_WIDTH_JOINER;
  }
  return out;
}

/** `text` as the characters a person sees, in order. */
export function graphemes(text: string): string[] {
  if (typeof Intl === 'undefined' || typeof Intl.Segmenter !== 'function') {
    return fallbackGraphemes(text);
  }
  const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  return Array.from(segmenter.segment(text), (s) => s.segment);
}
