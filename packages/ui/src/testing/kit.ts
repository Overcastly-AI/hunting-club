// Shared rendering for the behaviour tests: a kit section on its own, the opener of a runtime
// primitive, and the tab stops inside a node. The kit's own tests and the web's use these.
import { render } from '@testing-library/react';
import { createElement } from 'react';
import { TooltipProvider } from '../components/tooltip';
import { RUNTIME_PRIMITIVES, UI_KIT_SECTIONS } from '../kit/gallery';

/** Renders one kit section (its `id` in UI_KIT_SECTIONS), as the kit page does. */
export function renderKitSection(id: string) {
  const section = UI_KIT_SECTIONS.find((s) => s.id === id);
  if (!section) throw new Error(`No kit section "${id}"`);
  return render(createElement(TooltipProvider, null, createElement(section.Demo)));
}

/** The opener of a runtime primitive (the kit marks each with data-ui-open). */
export const kitOpener = (id: keyof typeof RUNTIME_PRIMITIVES) =>
  document.querySelector<HTMLElement>(`[data-ui-open="${id}"]`)!;

/** Every element a Tab press can reach, in DOM order (tabIndex 0 or more, not disabled). */
export const tabStops = (root: HTMLElement) =>
  [
    ...root.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]'),
  ].filter((el) => el.tabIndex >= 0 && !(el as HTMLButtonElement).disabled);
