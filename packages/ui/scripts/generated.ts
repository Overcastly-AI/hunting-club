// The files this package generates from @huntclub/design, relative to the package directory
// (where `npm run theme` and the tests run).
import { uiStylesCss, uiThemeCss } from '@huntclub/design';

export const GENERATED_FILES = [
  { path: 'src/theme.css', content: uiThemeCss },
  { path: 'src/styles.css', content: uiStylesCss },
] as const;
