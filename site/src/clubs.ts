// The clubs page's two early access forms (launch order S4: halfway down and at the end), each
// with its own name for a screen reader and its own ids. Plain TypeScript, so the job test
// (e2e/site/P04) reads the same names the page draws.

export const SIGN_UP_FORMS = {
  middle: { place: 'club-middle', label: 'Get club early access' },
  bottom: { place: 'club-bottom', label: 'Put your club on the list' },
} as const;
