// jsdom stand-ins shared by every web test setup (packages/ui, web): jsdom has no modal
// <dialog> (showModal/close) or ResizeObserver (Radix popper sizing). Minimal, so components
// run; real behaviour is checked in Chromium (the kit page and web/scripts/ui-check.ts).
// Testing Library cleans up after each test automatically when vitest globals are on.

if (typeof HTMLDialogElement !== 'undefined' && !HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    if (!this.hasAttribute('open')) return;
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
}

if (!('ResizeObserver' in globalThis)) {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

export {};
