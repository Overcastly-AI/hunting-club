// A page's heading takes focus on arrival (usePageHeadingFocus) in the commit that shows the page,
// so nothing can act on the page before focus lands (CI 2026-12-14: on a slow run the sign-in
// field was focused, then the heading's late focus took it away).
import { render } from '@testing-library/react';
import { act, useLayoutEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { usePageHeadingFocus } from '../components/Page';

/** React's flag for "updates are wrapped in act" (Testing Library sets it on). */
const reactGlobals = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };

function Heading() {
  return (
    <h1 ref={usePageHeadingFocus()} tabIndex={-1}>
      Sign in
    </h1>
  );
}

/** A commit that takes longer than React's 5 ms slice, so it yields before its passive effects. */
function SlowCommit() {
  useLayoutEffect(() => {
    const until = performance.now() + 20;
    while (performance.now() < until);
  }, []);
  return null;
}

/** document.activeElement when `host` first shows a heading (a MutationObserver's microtask). */
const focusWhenShown = (host: HTMLElement) =>
  new Promise<Element | null>((resolve) => {
    new MutationObserver((_, observer) => {
      if (!host.querySelector('h1')) return;
      observer.disconnect();
      resolve(document.activeElement);
    }).observe(host, { childList: true, subtree: true });
  });

it('has focus on the heading as soon as the page shows, however slow its commit', async () => {
  // The first heading of a page load keeps focus at the top of the document (the skip link).
  render(<Heading />).unmount();
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const shown = focusWhenShown(host);
  // Outside act, as an answer arriving from the network renders (the sign-in page after restore).
  const actEnvironment = reactGlobals.IS_REACT_ACT_ENVIRONMENT;
  reactGlobals.IS_REACT_ACT_ENVIRONMENT = false;
  try {
    root.render(
      <>
        <Heading />
        <SlowCommit />
      </>,
    );
    expect(await shown).toBe(host.querySelector('h1'));
  } finally {
    reactGlobals.IS_REACT_ACT_ENVIRONMENT = actEnvironment;
    act(() => root.unmount());
    host.remove();
  }
});
