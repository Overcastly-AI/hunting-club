// The dev-only kit of the new UI primitives (packages/ui, shadcn) at /app/#/_kit/ui: every
// primitive in its variants and sizes, with the theme switch on top. The Chromium check
// (scripts/ui-check.ts) opens each runtime primitive here under the real CSP and measures the
// controls. Production builds never include it.
import { UiKitSections } from '@huntclub/ui/kit/gallery';
import { ThemeChoice } from '../shell/Account';

export function UiKit() {
  return (
    <div className="min-h-svh bg-background px-4 py-8 text-foreground sm:px-8">
      <div className="mx-auto flex max-w-page flex-col">
        <header className="flex flex-wrap items-end justify-between gap-6 border-b border-border pb-8">
          <div className="flex max-w-column flex-col gap-2">
            <h1 className="m-0 text-page-title">UI kit</h1>
            <p className="m-0 text-body text-muted-foreground">
              The shadcn primitives in packages/ui, sized to the redesign spec. Development only.
            </p>
          </div>
          <ThemeChoice />
        </header>
        <main>
          <UiKitSections />
        </main>
      </div>
    </div>
  );
}
