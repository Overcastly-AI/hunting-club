// The map's one top pill (redesign spec 6.4, 6.5): the HUD, round, 36 tall on a desktop and 40 on
// touch, at the map's top left. On the web it shows the next time only (nextTimeReadout: "Sunset
// in 2h", "Sunset 4:35 PM" or when the overdue alert goes out), since the sidebar or the tab bar
// already names the club, and no "N out" (positions only ever travel over the mesh). It is the
// conditions card's trigger: a popover under it with sunrise, sunset and the overdue time. While
// editing it becomes one line naming what is being edited, with Done and Cancel (EditPill).
import { mapChrome } from '@huntclub/design';
import { EDIT_PILL, type Wording } from '@huntclub/shared';
import { Button } from '@huntclub/ui/components/button';
import { Popover, PopoverContent, PopoverTrigger } from '@huntclub/ui/components/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@huntclub/ui/components/tooltip';
import { focusRing, touchHit } from '@huntclub/ui/lib/styles';
import { cn } from '@huntclub/ui/lib/utils';
import { ChevronDown, LoaderCircle, X, type LucideIcon } from 'lucide-react';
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
          pillSurface,
          mapFade,
          touchHit,
          focusRing,
          'group/pill max-w-[calc(100%-3*var(--map-chrome-inset)-var(--map-chrome-stack-button)-var(--map-pill-shift,0px))] cursor-pointer hover:bg-accent data-[state=open]:bg-accent [&_svg]:size-3.5 [&_svg]:shrink-0 [&_svg]:text-muted-foreground',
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
      </PopoverTrigger>
      <PopoverContent
        data-slot={MAP_SLOTS.conditions}
        align="start"
        sideOffset={mapChrome.inset}
        collisionPadding={{ left: mapChrome.inset, right: CLEAR_OF_CONTROLS }}
        aria-label={PILL_LABEL}
        className="w-[min(20rem,var(--radix-popover-content-available-width))] p-2"
      >
        {props.card}
      </PopoverContent>
    </Popover>
  );
}

/** What the save button says while the club service saves (then the editor closes). */
export const SAVING = EDIT_PILL.saving;

/**
 * The pill while editing: what is being edited, Done (the view's one orange action; it saves,
 * saying "Saving…" with a spinner meanwhile) and Cancel. The icon group hides while editing, so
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
        'max-w-[calc(100%-2*var(--map-chrome-inset)-var(--map-pill-shift,0px))] gap-1 pr-1 touch:gap-2 short:max-w-[min(calc(100%-2*var(--map-chrome-inset)-var(--map-pill-shift,0px)),calc(var(--map-chrome-sheet-side-width)-var(--map-chrome-inset)))] touch:pr-1',
      )}
    >
      <p className="m-0 mr-1 min-w-0 flex-1 truncate font-semibold">{props.label}</p>
      <Button
        size="sm"
        className="h-7 rounded-full touch:h-8"
        aria-busy={busy || undefined}
        aria-disabled={busy || undefined}
        onClick={() => {
          if (!busy) props.onDone();
        }}
      >
        {busy ? <LoaderCircle data-slot="spinner" aria-hidden className="animate-spin" /> : null}
        {busy ? SAVING : EDIT_PILL.done}
      </Button>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            className="size-7 rounded-full touch:size-8"
            aria-label={EDIT_PILL.cancel}
            onClick={props.onCancel}
            disabled={busy}
          >
            <X aria-hidden />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{EDIT_PILL.cancel}</TooltipContent>
      </Tooltip>
    </div>
  );
}
