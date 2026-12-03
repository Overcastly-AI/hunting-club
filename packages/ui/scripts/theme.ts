// Writes src/theme.css and src/styles.css from @huntclub/design (theme.ts is the one source of
// every value). src/__tests__/theme.test.ts fails while either file is out of date.
//   npm run theme -w @huntclub/ui
import { writeFileSync } from 'node:fs';
import { GENERATED_FILES } from './generated';

for (const { path, content } of GENERATED_FILES) {
  writeFileSync(path, content());
  console.log(`wrote ${path}`);
}
