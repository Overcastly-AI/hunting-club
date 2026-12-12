import { COMPACT_MEDIA, mapChrome } from '@huntclub/design';
import { APP_LABELS, SEARCH_CONTROL, TILT_CONTROL } from '@huntclub/shared';
import { Button } from '@huntclub/ui/components/button';
import { ButtonGroup, ButtonGroupSeparator } from '@huntclub/ui/components/button-group';
import { Popover, PopoverContent, PopoverTrigger } from '@huntclub/ui/components/popover';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@huntclub/ui/components/sheet';
import { Tooltip, TooltipContent, TooltipTrigger } from '@huntclub/ui/components/tooltip';
import { hudSurface } from '@huntclub/ui/lib/styles';
import { cn } from '@huntclub/ui/lib/utils';
import {
  Layers,
  LocateFixed,
  Fullscreen,
  Minus,
  Plus,
  Search,
  type LucideIcon,
} from 'lucide-react';
import { type ReactNode } from 'react';
import { useMediaQuery } from '@huntclub/ui/hooks/use-media-query';
import { mapFade } from './classes';
import { MAP_SLOTS } from './slots';
import { canLocate, type LocationFix, useLocate } from './useLocate';
import { LayersPanel, type LayersProps } from './LayersPanel';

/** A cell of the right edge's icon group: an icon button named by its tooltip (on its left). */
function ControlCell(props: {
  label: string;
  /** Its icon, or a short word in its place (3D). */
  icon: LucideIcon | string;
  onClick?: () => void;
  busy?: boolean;
  /** A toggle: on (aria-pressed), drawn in the pressed accent. */
  pressed?: boolean;
  className?: string;
  /** Wraps the button (a Popover trigger) inside the tooltip's trigger. */
  wrap?: (button: ReactNode) => ReactNode;
}) {
  const button = (
    <Button
      variant="ghost"
      size="icon"
      aria-label={props.label}
      aria-busy={props.busy || undefined}
      aria-pressed={props.pressed}
      onClick={props.onClick}
      className={cn(
        'size-(--map-chrome-icon-cell) rounded-none bg-transparent aria-expanded:bg-accent aria-pressed:bg-primary aria-pressed:text-primary-foreground aria-pressed:hover:bg-primary/90',
        props.className,
      )}
    >
      {typeof props.icon === 'string' ? (
        <span aria-hidden className="text-small font-bold tracking-tight">
          {props.icon}
        </span>
      ) : (
        <props.icon aria-hidden />
      )}
    </Button>
  );
  return (
    <Tooltip>
      <TooltipTrigger asChild>{props.wrap ? props.wrap(button) : button}</TooltipTrigger>
      <TooltipContent side="left">{props.label}</TooltipContent>
    </Tooltip>
  );
}

/**
 * The map's own controls (redesign spec 6.4, 6.5): one joined HUD icon group at the right edge,
 * its cells 48 px square everywhere (`mapChrome.iconGroup`), each cell named by its tooltip.
 * Layers opens beside it (a popover to its left; a short sheet on an upright phone): the shared
 * layer picker (LayersPanel) and Fit property. Then, on a desktop, zoom in
 * and out (touch zooms with the fingers); then Find me (the admin's own location, used here only
 * and never sent). Search for a place (PlaceSearch) sits under Layers, and under it on Hunt
 * Hybrid 3D, which tilts the map onto the terrain and back with one tap.
 */
export function MapControls(
  props: LayersProps & {
    onZoom: (delta: number) => void;
    onLocate: (fix: LocationFix) => void;
    /** Search for a place (PlaceSearch). */
    onSearch: () => void;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** 3D, where the basemap can tilt (Hunt Hybrid): on, and the tap that turns it on or off. */
    tilt?: { on: boolean; onToggle: () => void } | undefined;
    /** The club's map pack could not be read: say so under the stack. */
    packUnreadable: boolean;
  },
) {
  // A popover from the tablet width up (and on a phone on its side, where a bottom sheet would
  // cover the short map); a short bottom sheet on an upright phone.
  const wide = !useMediaQuery(COMPACT_MEDIA);
  const { locating, locate } = useLocate(props.onLocate);
  const layers = <LayersPanel {...props} />;
  return (
    <div
      data-slot={MAP_SLOTS.controls}
      className={cn(
        'absolute top-(--map-chrome-inset) right-(--map-chrome-inset) z-2 flex flex-col items-end gap-2',
        mapFade,
      )}
    >
      <ButtonGroup orientation="vertical" surface="hud" aria-label="Map controls">
        {wide ? (
          <Popover open={props.open} onOpenChange={props.onOpenChange}>
            <ControlCell
              label="Layers"
              icon={Layers}
              wrap={(button) => <PopoverTrigger asChild>{button}</PopoverTrigger>}
            />
            <PopoverContent
              side="left"
              align="start"
              sideOffset={mapChrome.inset}
              data-slot={MAP_SLOTS.layers}
              aria-label="Map layers"
              className={LAYERS_POPOVER}
            >
              {layers}
            </PopoverContent>
          </Popover>
        ) : (
          <ControlCell
            label="Layers"
            icon={Layers}
            onClick={() => props.onOpenChange(!props.open)}
          />
        )}
        <ButtonGroupSeparator orientation="horizontal" />
        <ControlCell label={SEARCH_CONTROL} icon={Search} onClick={props.onSearch} />
        {props.tilt ? (
          <>
            <ButtonGroupSeparator orientation="horizontal" />
            <ControlCell
              label={TILT_CONTROL}
              icon="3D"
              pressed={props.tilt.on}
              onClick={props.tilt.onToggle}
            />
          </>
        ) : null}
        <ButtonGroupSeparator orientation="horizontal" className="max-lg:hidden" />
        <ControlCell
          label="Zoom in"
          icon={Plus}
          onClick={() => props.onZoom(1)}
          className="max-lg:hidden"
        />
        <ButtonGroupSeparator orientation="horizontal" className="max-lg:hidden" />
        <ControlCell
          label="Zoom out"
          icon={Minus}
          onClick={() => props.onZoom(-1)}
          className="max-lg:hidden"
        />
        {props.onFit ? (
          <>
            <ButtonGroupSeparator orientation="horizontal" />
            <ControlCell
              label={APP_LABELS.fitProperty}
              icon={Fullscreen}
              onClick={() => {
                props.onFit!();
                props.onOpenChange(false);
              }}
            />
          </>
        ) : null}
        {canLocate() ? (
          <>
            <ButtonGroupSeparator orientation="horizontal" />
            <ControlCell
              label={APP_LABELS.findMe}
              icon={LocateFixed}
              busy={locating === 'busy'}
              onClick={locate}
            />
          </>
        ) : null}
      </ButtonGroup>
      {locating === 'failed' ? (
        <MapNote slot="locateNote">
          Location is off for this site. Turn it on in the browser, or move the map by hand.
        </MapNote>
      ) : null}
      {props.packUnreadable ? <MapNote slot="packNote">{PACK_UNREADABLE}</MapNote> : null}
      {wide ? null : (
        <Sheet open={props.open} onOpenChange={props.onOpenChange}>
          <SheetContent side="bottom" data-slot={MAP_SLOTS.layers} className={LAYERS_SHEET}>
            <SheetHeader className="pb-0">
              <SheetTitle>Map layers</SheetTitle>
            </SheetHeader>
            <div className="px-4 pb-4">{layers}</div>
          </SheetContent>
        </Sheet>
      )}
    </div>
  );
}

/**
 * The Layers popover (tablets, desktops, a phone on its side): 360 wide so no label or source
 * line wraps, as tall as what it holds up to three quarters of the window, scrolling inside
 * (UAT 2026-12-05: 300 wide and the window's whole height at 1280).
 */
export const LAYERS_POPOVER =
  'max-h-[min(var(--radix-popover-content-available-height),75dvh)] w-[min(22.5rem,var(--radix-popover-content-available-width))] overflow-y-auto';

/** What the map says when the club's map pack cannot be read (missing, or not an archive). */
export const PACK_UNREADABLE = "Couldn't load the club's map pack, so the map shows without it.";

/** A short status line under the icon stack (Find me's, the map pack's), on the HUD surface. */
function MapNote(props: { slot: 'locateNote' | 'packNote'; children: ReactNode }) {
  return (
    <p
      data-slot={MAP_SLOTS[props.slot]}
      role="status"
      className={cn(
        'm-0 w-[min(16rem,calc(100vw-4*var(--map-chrome-inset)))] rounded-lg px-3 py-2 text-small text-foreground',
        hudSurface,
      )}
    >
      {props.children}
    </p>
  );
}

/**
 * The Layers sheet on an upright phone: always its full height (the kit's 88%), so opening a
 * layer's Info and going back never moves it (UAT 2026-12-05, iPhone 15). Its header (the title
 * and Close) stays put while the rows scroll.
 */
export const LAYERS_SHEET = 'h-[88dvh]';
