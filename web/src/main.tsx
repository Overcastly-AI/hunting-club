import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Root } from './Root';
import { createWebClubServices } from './cloud';
import { continueLoadingRun } from './components/Loading';
import { applyAppStyles, firstPaintShown } from './components/firstPaint';
// The UI kit's Tailwind stylesheet (packages/ui): a file in the build, like every stylesheet.
import './ui.css';

// A build links the stylesheet from index.html (global-stylesheet.ts); `vite dev` has no
// built file, so it injects the same stylesheet here.
if (import.meta.env.DEV) {
  void import('./theme/css').then(({ globalCss }) => {
    const style = document.createElement('style');
    style.textContent = globalCss();
    document.head.append(style);
  });
}

// index.html's first paint is showing (first-paint.ts): React's own placeholder takes over at once.
if (firstPaintShown()) continueLoadingRun();

// React replaces index.html's first paint inside #root when it first draws, once the app's
// stylesheets are on (they load without blocking the first paint: first-paint.ts).
void applyAppStyles().then(() =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <Root {...createWebClubServices()} location={window.location} />
    </StrictMode>,
  ),
);
