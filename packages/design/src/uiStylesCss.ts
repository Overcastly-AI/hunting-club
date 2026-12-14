// The web's base styles (ui.ts uiStylesCss): fonts, the search field's clear button and the logo
// lockup, under the theme's CSS layers.
import { rem } from './cssTokens';
import { LOGO_ATTR, LOGO_LOCKUP } from './logo';
import { CSS_LAYER_ORDER } from './uiControls';
import { UI_THEME_CSS_HEADER } from './uiThemeCss';
import { UI_FONT_STRETCH } from './uiTokens';

/** A search field's clear icon, in px: the kit's small icon (a field's leading Search is 16). */
const SEARCH_CLEAR_ICON = 16;

/**
 * Its shape: Lucide's X (the kit's icons), as a mask, so it fills with the theme's colour. A mask
 * reads only the shape's alpha: `currentColor` in an image is opaque, whatever its hue.
 */
const SEARCH_CLEAR_MASK = `url("data:image/svg+xml,${encodeURIComponent(
  "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round'><path d='M18 6 6 18M6 6l12 12'/></svg>",
)}") center / contain no-repeat`;

/**
 * A search field's clear (x), once there is text: the theme's second-line ink, drawn through
 * the X icon's shape, never the browser's own (white in a dark scheme: Red light's Search
 * for a place drew #FFFFFF, UI Director's review of PR 370, 2026-12-11).
 */
function searchClearCss(): string[] {
  return [
    "  input[type='search']::-webkit-search-cancel-button {",
    '    -webkit-appearance: none;',
    '    appearance: none;',
    `    width: ${rem(SEARCH_CLEAR_ICON)};`,
    `    height: ${rem(SEARCH_CLEAR_ICON)};`,
    '    cursor: pointer;',
    '    background-color: var(--muted-foreground);',
    `    -webkit-mask: ${SEARCH_CLEAR_MASK};`,
    `    mask: ${SEARCH_CLEAR_MASK};`,
    '  }',
  ];
}

/**
 * packages/ui/src/styles.css, the entry a web surface imports: the layer order first (so the
 * web's `base` layer sits between preflight and the utilities), Tailwind with no
 * automatic source scanning (each surface adds its own @source), tw-animate-css, the theme,
 * and the base rules. Under reduced motion every primitive is instant.
 */
export function uiStylesCss(): string {
  return [
    UI_THEME_CSS_HEADER,
    CSS_LAYER_ORDER,
    "@import 'tailwindcss' source(none);",
    "@import 'tw-animate-css';",
    "@import './theme.css';",
    "@source '.';",
    '',
    '@layer base {',
    '  * {',
    '    @apply border-border outline-ring;',
    '  }',
    '  html {',
    `    font-stretch: ${UI_FONT_STRETCH};`,
    '    -webkit-text-size-adjust: 100%;',
    '    text-size-adjust: 100%;',
    '  }',
    '  body {',
    '    @apply bg-background text-foreground font-sans text-body;',
    '  }',
    '  /* A modal <dialog> is open: the page behind does not scroll. */',
    '  html:has(:modal) {',
    '    overflow: hidden;',
    '  }',
    '  ::placeholder {',
    '    color: var(--placeholder);',
    '  }',
    ...searchClearCss(),
    '  @media (prefers-reduced-motion: reduce) {',
    '    [data-slot],',
    '    [data-slot]::before,',
    '    [data-slot]::after {',
    '      animation-duration: 0s !important;',
    '      transition-duration: 0s !important;',
    '    }',
    '  }',
    '}',
    '',
    ...logoLockupCss(),
    '',
  ].join('\n');
}

/**
 * The header lockup (logo.ts LOGO_LOCKUP): the bare mark at 1.4x the wordmark's cap height, 0.35x
 * its own height from the word, and the word in live Archivo 800 at 82% width, at the brand size.
 */
function logoLockupCss(): string[] {
  const lockup = `[${LOGO_ATTR}='lockup']`;
  const mark = `[${LOGO_ATTR}='mark']`;
  return [
    '@layer components {',
    `  ${lockup} {`,
    '    display: inline-flex;',
    '    align-items: center;',
    `    gap: ${LOGO_LOCKUP.gap};`,
    '    font-size: var(--text-brand);',
    '    line-height: var(--text-brand--line-height);',
    '    letter-spacing: var(--text-brand--letter-spacing);',
    `    font-weight: ${LOGO_LOCKUP.weight};`,
    `    font-stretch: ${LOGO_LOCKUP.stretch};`,
    '    color: var(--foreground);',
    '  }',
    `  ${mark} {`,
    '    display: inline-flex;',
    '    flex-shrink: 0;',
    `    height: ${LOGO_LOCKUP.markHeight};`,
    '  }',
    `  ${mark} > svg {`,
    '    height: 100%;',
    '    width: auto;',
    '  }',
    '}',
  ];
}
