// Every primitive in packages/ui, in its variants and sizes, with field content: the one list
// the jsdom tests (src/__tests__/kit.test.tsx: axe, behaviour), the web's kit page
// (/app/#/_kit/ui) and the Chromium checks (web/scripts/ui-check.ts: CSP, measured sizes) all
// use. Sample data is for the kit only.
import { type ReactNode } from 'react';
import { TooltipProvider } from '../components/tooltip';
import { Badges, Buttons, Cards, MapGroup } from './controls';
import { Alerts, Form, SegmentedDemo, Tables, TabsDemo } from './data';
import { Overlays } from './overlays';
import { Identity, SidebarDemo } from './shell';

export * from './primitives';

export interface KitSection {
  id: string;
  title: string;
  Demo: () => ReactNode;
}

/** Every section, in the order the kit page shows them. */
export const UI_KIT_SECTIONS: readonly KitSection[] = [
  { id: 'buttons', title: 'Button', Demo: Buttons },
  { id: 'button-group', title: 'ButtonGroup', Demo: MapGroup },
  { id: 'badges', title: 'Badge', Demo: Badges },
  { id: 'cards', title: 'Card', Demo: Cards },
  { id: 'tables', title: 'Table and DataTable', Demo: Tables },
  { id: 'tabs', title: 'Tabs', Demo: TabsDemo },
  { id: 'segmented', title: 'Segmented', Demo: SegmentedDemo },
  { id: 'form', title: 'Field, Input, Select, Textarea, Switch, Checkbox, RadioGroup', Demo: Form },
  { id: 'alerts', title: 'Alert', Demo: Alerts },
  { id: 'identity', title: 'Avatar, Separator, Breadcrumb, Skeleton, Empty', Demo: Identity },
  { id: 'sidebar', title: 'Sidebar', Demo: SidebarDemo },
  {
    id: 'overlays',
    title: 'Dialog, AlertDialog, Sheet, Popover, DropdownMenu, Tooltip, Toast',
    Demo: Overlays,
  },
];

/** The kit: every section under one TooltipProvider. */
export function UiKitSections() {
  return (
    <TooltipProvider>
      {UI_KIT_SECTIONS.map(({ id, title, Demo }) => (
        <section
          key={id}
          id={`ui-kit-${id}`}
          aria-labelledby={`ui-kit-${id}-title`}
          className="flex flex-col gap-4 border-b border-border py-8"
        >
          <h2 id={`ui-kit-${id}-title`} className="m-0 text-page-title">
            {title}
          </h2>
          <Demo />
        </section>
      ))}
    </TooltipProvider>
  );
}
