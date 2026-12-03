// The generated CSS is up to date with @huntclub/design (theme.ts is the one source of values).
import { readFileSync } from 'node:fs';
import { GENERATED_FILES } from '../../scripts/generated';

describe('generated theme files', () => {
  it.each(GENERATED_FILES.map((f) => [f.path, f] as const))(
    '%s matches @huntclub/design (run `npm run theme -w @huntclub/ui`)',
    (_path, file) => {
      expect(readFileSync(file.path, 'utf8')).toBe(file.content());
    },
  );
});
