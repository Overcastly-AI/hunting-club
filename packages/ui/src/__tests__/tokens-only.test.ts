// Theme tokens only (CLAUDE.md), in the kit's sources (the rules: testing/tokensOnly.ts).
import { join } from 'node:path';
import { filesMatching, sourceFiles, TOKEN_RULES } from '../testing/tokensOnly';

const SRC = join(__dirname, '..');

describe('the kit uses theme tokens only', () => {
  const sources = sourceFiles(SRC, new Set(['theme.css', 'styles.css']));

  it('finds the sources', () => {
    expect(sources.length).toBeGreaterThan(20);
  });

  it.each(TOKEN_RULES)('no %s', (_name, pattern) => {
    expect(filesMatching(SRC, sources, pattern)).toEqual([]);
  });
});
