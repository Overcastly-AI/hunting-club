/**
 * Makes `window.matchMedia` match only `queries` (a phone: the tab bar query; a phone on its
 * side: SHORT_MEDIA), until `vi.unstubAllGlobals()`. jsdom has no layout, so a test picks the
 * viewport by the queries the components ask.
 */
export function matchMediaOnly(...queries: string[]): void {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: queries.includes(query),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })),
  );
}
