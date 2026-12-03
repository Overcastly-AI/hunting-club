import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { contrastRows, DESIGN_DOCS, DESIGN_DOCS_DIR } from '../designDocs';

describe('design docs generated from theme.ts', () => {
  it.each(DESIGN_DOCS.map((d) => [d.file, d] as const))(
    'docs/design/%s is up to date (run `npm run docs -w @huntclub/design`)',
    (file, doc) => {
      expect(readFileSync(join(DESIGN_DOCS_DIR, file), 'utf8')).toBe(doc.content());
    },
  );

  it('checks as many pairs as the redesign spec counts, and none is below its floor', () => {
    // redesign-spec.md 1.3: field 74 of 74, daylight 82 of 82 (the 7:1 body rule and the HUD).
    expect(contrastRows('dark')).toHaveLength(74);
    expect(contrastRows('light')).toHaveLength(82);
    for (const name of ['dark', 'light'] as const)
      expect(contrastRows(name).filter((r) => r.ratio < r.floor)).toEqual([]);
  });
});
