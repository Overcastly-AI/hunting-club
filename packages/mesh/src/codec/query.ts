import { ChannelUrlError } from './channelUrlError';

/**
 * Tiny query parser (React Native's URL/URLSearchParams support is incomplete). A `+` reads as a
 * space (form encoding), except in the `literalPlus` parameters: base64 data, where `+` is a
 * base64 letter and a space can never be.
 */
export function parseQuery(
  query: string,
  opts: { literalPlus?: readonly string[] } = {},
): Map<string, string> {
  const out = new Map<string, string>();
  for (const part of query.split('&')) {
    if (!part) continue;
    const eq = part.indexOf('=');
    const k = eq < 0 ? part : part.slice(0, eq);
    const v = eq < 0 ? '' : part.slice(eq + 1);
    try {
      const key = decodeURIComponent(k);
      const raw = opts.literalPlus?.includes(key) ? v : v.replace(/\+/g, ' ');
      out.set(key, decodeURIComponent(raw));
    } catch {
      throw new ChannelUrlError('Link is not correctly encoded');
    }
  }
  return out;
}
