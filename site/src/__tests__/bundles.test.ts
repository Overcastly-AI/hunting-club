// The browser scripts as `vite build --mode client` bundles them (in memory): the header
// menu's and /join's, and they stay small (no protobuf codec, no page art).

import { gzipSync } from 'node:zlib';

import {
  FORMS_SCRIPT_ENTRY,
  JOIN_SCRIPT_ENTRY,
  MENU_SCRIPT_ENTRY,
  PAGE_VIEW_SCRIPT_ENTRY,
} from '../buildEntries';

import { MAX_MENU_SCRIPT_GZIP, useClientChunks } from './clientScripts';

describe('client scripts', () => {
  const { chunks, chunk } = useClientChunks();

  it('are four scripts (the header menu, the forms, the visit count and /join), the constants the forms and the count share, and the share tags the count and /join share', () => {
    expect(
      chunks()
        .map((c) => c.name)
        .sort(),
    ).toEqual(['app', 'forms', 'join', 'menu', 'pageview', 'shareLinks']);
    // The share tags (B3): the allow-list and how a tag is read or written, a few hundred bytes.
    const tags = chunk('shareLinks');
    expect(tags.isEntry).toBe(false);
    expect(tags.moduleIds.every((id) => /\/packages\/shared\/src\/shareLinks\.ts$/.test(id))).toBe(
      true,
    );
    expect(gzipSync(tags.code).length).toBeLessThanOrEqual(MAX_MENU_SCRIPT_GZIP);
    // The shared chunk is the app constants only (paths and domains), a few hundred bytes.
    const shared = chunk('app');
    expect(shared.isEntry).toBe(false);
    expect(shared.moduleIds.every((id) => /\/packages\/shared\/src\/app\.ts$/.test(id))).toBe(true);
    expect(gzipSync(shared.code).length).toBeLessThanOrEqual(MAX_MENU_SCRIPT_GZIP);
    expect(chunk('pageview').facadeModuleId?.endsWith(PAGE_VIEW_SCRIPT_ENTRY)).toBe(true);
    expect(chunk('forms').facadeModuleId?.endsWith(FORMS_SCRIPT_ENTRY)).toBe(true);
    expect(chunk('join').facadeModuleId?.endsWith(JOIN_SCRIPT_ENTRY)).toBe(true);
    expect(chunk('menu').facadeModuleId?.endsWith(MENU_SCRIPT_ENTRY)).toBe(true);
  });

  it('keep the menu script tiny, with nothing but the menu in it', () => {
    const menu = chunk('menu');
    expect(menu.moduleIds.filter((id) => !/\/src\/menu\//.test(id))).toEqual([]);
    expect(gzipSync(menu.code).length).toBeLessThanOrEqual(MAX_MENU_SCRIPT_GZIP);
  });
});
