import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { SRC, sourceFiles } from '../test-utils/sourceFiles';

const ALLOWED_DIRS = [join(SRC, 'theme')];
/** The hand-ported shadcn/ui kit. */
const UI = join(SRC, 'ui');
const COLOR_PATTERN = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/;

describe('theme usage', () => {
  it('has no hard-coded colors outside src/theme', () => {
    const offenders = sourceFiles(SRC, /\.tsx?$/, ALLOWED_DIRS).filter((file) =>
      COLOR_PATTERN.test(readFileSync(file, 'utf8')),
    );
    expect(offenders.map((file) => relative(SRC, file))).toEqual([]);
  });

  it('takes colours from the theme hook, except the map’s own symbols and labels', () => {
    // Map labels and their halo, your dot and scent cone, the help pin, the basemap background
    // the QR code and the club map editor's cross keep fixed colours in both themes. Hunter and stand markers are drawn
    // like the chrome (plate, ink, the freshness ring), so they follow the theme like
    // everything else, through useTheme() or makeStyles().
    const STATIC_COLOR_FILES = [
      'club/edit/Cross.tsx',
      'components/QrCode.tsx',
      'map/basemaps.ts',
      'map/components/HaloText.tsx',
      'map/components/ScaleBar.tsx',
      'map/components/YouMarker.tsx',
      'safety/components/HelpMarker.tsx',
    ];
    const importers = sourceFiles(SRC, /\.tsx?$/, ALLOWED_DIRS)
      .filter((file) =>
        /import \{[^}]*\bcolors\b[^}]*\} from '[./]*theme'/.test(readFileSync(file, 'utf8')),
      )
      .map((file) => relative(SRC, file))
      .sort();
    expect(importers).toEqual(STATIC_COLOR_FILES);
  });

  it('scans the shadcn port (src/ui) like every other source file', () => {
    const scanned = sourceFiles(SRC, /\.tsx?$/, ALLOWED_DIRS);
    const ui = sourceFiles(UI, /\.tsx?$/);
    expect(ui.length).toBeGreaterThanOrEqual(15);
    for (const file of ui) expect(scanned).toContain(file);
  });

  it('draws src/ui from the ui tokens only: no literal colour, size, radius, type or old token', () => {
    // Every colour, radius, control size and type style comes from useUiTheme() / makeUiStyles
    // (ui.ts via theme.ts) and every spacing from the 4 px scale; the pre-redesign tokens
    // (textStyles, radii, theme.colors, BUTTON_HEIGHT) are not used.
    const RULES: [string, RegExp][] = [
      ['an old token', /\b(?:textStyles|radii|BUTTON_HEIGHT|theme\.colors)\b|\bmakeStyles\(/],
      [
        'a literal size',
        /\b(?:fontSize|lineHeight|letterSpacing|borderRadius|(?:min|max)?(?:[Hh]eight|[Ww]idth)|padding\w*|margin\w*|gap|border\w*Width)\s*:\s*[1-9]/,
      ],
      ['a font family by name', /fontFamily:\s*'/],
    ];
    const offenders = sourceFiles(UI, /\.tsx?$/).flatMap((file) => {
      const text = readFileSync(file, 'utf8');
      return RULES.filter(([, pattern]) => pattern.test(text)).map(
        ([rule]) => `${relative(SRC, file)}: ${rule}`,
      );
    });
    expect(offenders).toEqual([]);
  });

  it('never fades a disabled control (faded text drops under 4.5:1 in the light theme)', () => {
    const offenders = sourceFiles(SRC, /\.tsx$/)
      .filter((file) => /disabled\)?\s*&&\s*\{\s*opacity/.test(readFileSync(file, 'utf8')))
      .map((file) => relative(SRC, file));
    expect(offenders).toEqual([]);
  });
});
