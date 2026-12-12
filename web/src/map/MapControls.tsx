import { COMPACT_MEDIA, mapChrome } from '@huntclub/design';
import { SEARCH_CONTROL } from '@huntclub/shared';
import { ButtonGroup, ButtonGroupSeparator } from '@huntclub/ui/components/button-group';
import { Popover, PopoverContent, PopoverTrigger } from '@huntclub/ui/components/popover';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@huntclub/ui/components/sheet';
import { hudSurface } from '@huntclub/ui/lib/styles';
import { cn } from '@huntclub/ui/lib/utils';
import { Layers, Search } from 'lucide-react';
import { type ReactNode } from 'react';
import { useMediaQuery } from '@huntclub/ui/hooks/use-media-query';
import { mapFade } from './classes';
import { MAP_SLOTS } from './slots';
import { canLocate, type LocationFix, useLocate } from './useLocate';
import { LayersPanel, type LayersProps } from './LayersPanel';
import { ControlCell, FindMeCell, FitCell, TiltCell, ZoomCells } from './ControlCells';

type MapControlsProps = LayersProps & {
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
};

/**
 * The map's own controls (redesign spec 6.4, 6.5): one joined HUD icon group at the right edge,
 * its cells 48 px square everywhere (`mapChrome.iconGroup`), each cell named by its tooltip.
 * Layers opens beside it (a popover to its left; a short sheet on an upright phone): the shared
 * layer picker (LayersPanel) and Fit property. Then, on a desktop, zoom in
 * and out (touch zooms with the fingers); then Find me (the admin's own location, used here only
 * and never sent). Search for a place (PlaceSearch) sits under Layers, and under it on Hunt
 * Hybrid 3D, which tilts the map onto the terrain and back with one tap.
 */
export function MapControls(props: MapControlsProps) {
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
        <LayersCell wide={wide} open={props.open} onOpenChange={props.onOpenChange}>
          {layers}
        </LayersCell>
        <ButtonGroupSeparator orientation="horizontal" />
        <ControlCell label={SEARCH_CONTROL} icon={Search} onClick={props.onSearch} />
        <TiltCell tilt={props.tilt} />
        <ZoomCells onZoom={props.onZoom} />
        <FitCell onFit={props.onFit} onOpenChange={props.onOpenChange} />
        {canLocate() ? <FindMeCell busy={locating === 'busy'} onClick={locate} /> : null}
      </ButtonGroup>
      {locating === 'failed' ? (
        <MapNote slot="locateNote">
          Location is off for this site. Turn it on in the browser, or move the map by hand.
        </MapNote>
      ) : null}
      {props.packUnreadable ? <MapNote slot="packNote">{PACK_UNREADABLE}</MapNote> : null}
      {wide ? null : (
        <LayersSheet open={props.open} onOpenChange={props.onOpenChange}>
          {layers}
        </LayersSheet>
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
  'max-h-[min(var(--radix-popover-content-available-height),75dvh)] w-[min(var(--container-panel),var(--radix-popover-content-available-width))] overflow-y-auto';

/** What the map says when the club's map pack cannot be read (missing, or not an archive). */
export const PACK_UNREADABLE = "Couldn't load the club's map pack, so the map shows without it.";

/** A short status line under the icon stack (Find me's, the map pack's), on the HUD surface. */
function MapNote(props: { slot: 'locateNote' | 'packNote'; children: ReactNode }) {
  return (
    <p
      data-slot={MAP_SLOTS[props.slot]}
      role="status"
      className={cn(
        'm-0 w-[min(var(--container-hint),calc(100vw-4*var(--map-chrome-inset)))] rounded-lg px-3 py-2 text-small text-foreground',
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

/**
 * Layers: a popover to the stack's left from the tablet width up (and on a phone on its side,
 * where a bottom sheet would cover the short map); on an upright phone, a cell that opens
 * LayersSheet.
 */
function LayersCell(props: {
  wide: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  if (!props.wide)
    return (
      <ControlCell label="Layers" icon={Layers} onClick={() => props.onOpenChange(!props.open)} />
    );
  return (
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
        {props.children}
      </PopoverContent>
    </Popover>
  );
}

/** Layers on an upright phone: a short bottom sheet (LAYERS_SHEET). */
function LayersSheet(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <Sheet open={props.open} onOpenChange={props.onOpenChange}>
      <SheetContent side="bottom" data-slot={MAP_SLOTS.layers} className={LAYERS_SHEET}>
        <SheetHeader className="pb-0">
          <SheetTitle>Map layers</SheetTitle>
        </SheetHeader>
        <div className="px-4 pb-4">{props.children}</div>
      </SheetContent>
    </Sheet>
  );
}
