// The map's one top pill (redesign spec 6.4, 6.5): the HUD, round, 36 tall on a desktop and 40 on
// touch, at the map's top left. On the web it shows the next time only (nextTimeReadout: "Sunset
// in 2h", "Sunset 4:35 PM" or when the overdue alert goes out), since the sidebar or the tab bar
// already names the club, and no "N out" (positions only ever travel over the mesh). It is the
// conditions card's trigger: a popover under it with sunrise, sunset and the overdue time. While
// editing it becomes one line naming what is being edited, with Done and Cancel (EditPill). The
// button is the 48 tall tap around the drawn pill (tapBox), raised by the difference, so the pill
// sits where it did (UI review 2026-12-17).
import { mapChrome } from '@huntclub/design';
import { EDIT_PILL, type Wording } from '@huntclub/shared';
import { Button } from '@huntclub/ui/components/button';
import { Popover, PopoverContent, PopoverTrigger } from '@huntclub/ui/components/popover';
import { tapBox, tapFocusRing } from '@huntclub/ui/lib/styles';
import { cn } from '@huntclub/ui/lib/utils';
import { ChevronDown, type LucideIcon } from 'lucide-react';
import { BusyButton } from '../components/BusyButton';
import type { ReactNode } from 'react';
import { Spoken } from '../components/ConditionsStrip';
import { mapFade, pillSurface, topLeft } from './classes';
import { MAP_SLOTS } from './slots';

/** The pill's button name, before the time it shows. */
export const PILL_LABEL = 'Today at the property';

/**
 * The room the card keeps clear at the map's right: the icon group and the inset either side,
 * so Layers and Find me stay in reach while it is open.
 */
const CLEAR_OF_CONTROLS = 2 * mapChrome.inset + mapChrome.stack.button;

export function MapPill(props: {
  next: Wording;
  /** The next time's icon: sunset, or the overdue alarm. */
  icon: LucideIcon;
  /** The card a tap drops: the conditions. */
  card: ReactNode;
}) {
  return (
    <Popover>
      <PopoverTrigger
        data-slot={MAP_SLOTS.pill}
        className={cn(
          topLeft,
          tapBox,
          mapFade,
          'group/pill -my-[calc((var(--ui-hit)-var(--ui-pill))/2)] max-w-[calc(100%-3*var(--map-chrome-inset)-var(--map-chrome-stack-button)-var(--map-pill-shift,0px))] justify-start',
        )}
      >
        <span
          className={cn(
            pillSurface,
            tapFocusRing,
            'min-w-0 max-w-full group-hover/pill:bg-accent group-data-[state=open]/pill:bg-accent [&_svg]:size-3.5 [&_svg]:shrink-0 [&_svg]:text-muted-foreground',
          )}
        >
          <span className="sr-only">{PILL_LABEL}, </span>
          <props.icon aria-hidden />
          <span data-slot={MAP_SLOTS.pillNext} className="min-w-0 truncate">
            <Spoken wording={props.next} />
          </span>
          <ChevronDown
            aria-hidden
            className="transition-transform group-data-[state=open]/pill:rotate-180"
          />
        </span>
      </PopoverTrigger>
      <PopoverContent
        data-slot={MAP_SLOTS.conditions}
        align="start"
        sideOffset={mapChrome.inset}
        collisionPadding={{ left: mapChrome.inset, right: CLEAR_OF_CONTROLS }}
        aria-label={PILL_LABEL}
        className="w-[min(var(--container-hint),var(--radix-popover-content-available-width))] p-2"
      >
        {props.card}
      </PopoverContent>
    </Popover>
  );
}

/** What the save button says while the club service saves (then the editor closes). */
export const SAVING = EDIT_PILL.saving;

/**
 * The pill while editing: what is being edited, Cancel and Done (the view's one orange action; it
 * saves, saying "Saving…" with a spinner meanwhile), both in words and drawn 48 tall on every
 * screen (`h-hit`, the owner's 48 px minimum: UI review 2026-12-08 measured them 32), so the pill
 * is 48 tall while editing, Done its round right end. The icon group hides while editing, so
 * the pill may run the map's width ("Drawing property line" whole on an iPhone SE); beside a
 * phone's side sheet it keeps to the sheet's column, so the open map runs its whole height.
 */
export function EditPill(props: {
  label: string;
  onDone: () => void;
  onCancel: () => void;
  busy?: boolean;
}) {
  const busy = props.busy ?? false;
  return (
    <div
      data-slot={MAP_SLOTS.editPill}
      role="group"
      aria-label={props.label}
      className={cn(
        topLeft,
        pillSurface,
        mapFade,
        'h-hit max-w-[calc(100%-2*var(--map-chrome-inset)-var(--map-pill-shift,0px))] gap-1 pr-0 touch:gap-2 short:max-w-[min(calc(100%-2*var(--map-chrome-inset)-var(--map-pill-shift,0px)),calc(var(--map-chrome-sheet-side-width)-var(--map-chrome-inset)))] touch:pr-0',
      )}
    >
      <p className="m-0 mr-1 min-w-0 flex-1 truncate font-semibold">{props.label}</p>
      {/* Both in words, as in the app (a tablet has no hover for a tooltip): Cancel, then Done. */}
      <Button
        variant="ghost"
        size="sm"
        className="h-hit rounded-full px-2.5"
        onClick={props.onCancel}
        disabled={busy}
      >
        {EDIT_PILL.cancel}
      </Button>
      <BusyButton
        size="sm"
        className="h-hit rounded-full px-3.5"
        busy={busy}
        busyLabel={SAVING}
        onClick={props.onDone}
      >
        {EDIT_PILL.done}
      </BusyButton>
    </div>
  );
}
