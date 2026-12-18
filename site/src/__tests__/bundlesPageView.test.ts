// The visit count script as the client build bundles it: tiny, no schema library, nothing that
// reads or stores anything about the browser.
import { gzipSync } from 'node:zlib';
import { MAX_PAGE_VIEW_SCRIPT_GZIP, useClientChunks } from './clientScripts';

describe('client scripts', () => {
  const { chunk } = useClientChunks();

  it('keep the visit count tiny: no schema library, and nothing that reads or stores anything about the browser', () => {
    const pageview = chunk('pageview');
    const outside = pageview.moduleIds.filter(
      (id) =>
        !/\/site\/src\/(analytics\/|endpoints\.ts$)/.test(id) &&
        !/\/packages\/shared\/src\/(app|cloud|site\/siteAnalytics|time)\.ts$/.test(id),
    );
    expect(outside).toEqual([]);
    expect(gzipSync(pageview.code).length).toBeLessThanOrEqual(MAX_PAGE_VIEW_SCRIPT_GZIP);
    // No cookies, browser storage or fingerprinting: none of these is even named.
    for (const word of [
      'cookie',
      'localStorage',
      'sessionStorage',
      'indexedDB',
      'userAgent',
      'screen',
      'devicePixelRatio',
      'getContext',
      'plugins',
      'hardwareConcurrency',
      'languages',
    ]) {
      expect(pageview.code).not.toContain(word);
    }
  });
});
