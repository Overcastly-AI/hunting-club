// Theme tokens only (CLAUDE.md), in the web admin's sources, by the kit's and the site's rules
// (@huntclub/ui testing/tokensOnly.ts): a colour comes from a theme token (the QR code's plate
// among them), never a Tailwind palette colour such as bg-white.
import { join } from 'node:path';
import { filesMatching, sourceFiles, TOKEN_RULES } from '@huntclub/ui/testing/tokensOnly';

const SRC = join(import.meta.dirname, '..');

describe('the web admin uses theme tokens only', () => {
  const sources = sourceFiles(SRC);

  it('finds the sources', () => {
    expect(sources.length).toBeGreaterThan(100);
  });

  it.each(TOKEN_RULES)('no %s', (_name, pattern) => {
    expect(filesMatching(SRC, sources, pattern)).toEqual([]);
  });
});
