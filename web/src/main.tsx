import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { isAdminPath, trimPath } from './adminPath';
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

// The entry holds React and what starts the page, nothing more: index.html's first paint shows
// while the rest loads in parallel, each its own file (the pages, their placeholders, and the club
// clients with their response schemas). The admin's code starts loading at once, not after Root.
// React's first render waits only for Root and the placeholders (first-render-budget.ts holds
// them to a budget); the club clients and the admin load behind the admin's own placeholder.
const root = import('./Root');
const loading = import('./components/Loading');
const services = import('./cloud').then((cloud) => cloud.createWebClubServices());
if (isAdminPath(trimPath(window.location.pathname))) void import('./App');

// React replaces index.html's first paint inside #root when it first draws, once the app's
// stylesheets are on (they load without blocking the first paint: first-paint.ts). Where the first
// paint is showing, React's own placeholder takes over from it at once (continueLoadingRun).
void Promise.all([root, loading, applyAppStyles()]).then(([{ Root }, { continueLoadingRun }]) => {
  if (firstPaintShown()) continueLoadingRun();
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <Root services={services} location={window.location} />
    </StrictMode>,
  );
});
