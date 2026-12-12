// The club plan: the club's own property line, zones and stands, for the admin pages where the
// map is the page (docs/DESIGN.md "The map is the page"). Under it, the ground MapLibre draws
// (engine.ts): the shared style catalog's style for the chosen layers (mapStyle.ts
// `buildMapStyle`: Hunt Hybrid, Hunt Topo or Night Scout and the overlays on, read through our
// tile host, the one host the CSP allows, MAP_TILE_ORIGINS), with the club's own map pack right above its base
// when one is ready, which still shows offline; with neither, a plain ground. An
// `interactive` map pans and zooms (drag, wheel, arrow keys, its own buttons on a desktop, and
// on touch a two-finger pinch anywhere on the map or a double tap on its ground) and goes
// anywhere, so an admin with nothing drawn yet can find the property. It draws only real
// geometry: nothing here is decoration or a sample unless the caller says so. MapLibre is the one
// engine that draws it, flat and tilted to 3D alike: the club's zones and property line are
// layers of the style (clubLayers.ts, the zones' the same as the app's), its stands and names
// markers pinned to their places (ClubMarkers), named by the shared label rule. Flat, the ground
// takes the gestures and moves MapLibre with the view, so an editor's corners drawn over it
// (MapLayer) stay on the picture; tilted, MapLibre takes them. The chrome is HTML and SVG with
// theme-token classes and the shared spec's numbers as attributes (mapChrome), so the CSP needs
// no inline styles. Parts are named by `data-slot` (slots.ts) for tests and the shoot.
// The map's state lives in hooks (useClubMap) and its parts in their own files (ClubMapGround,
// ClubMapChrome); this file composes them.
import { MAP_STYLE_ATTRIBUTE, THEME_ATTRIBUTE } from '@huntclub/design';
import { TooltipProvider } from '@huntclub/ui/components/tooltip';
import { PortalTheme } from '@huntclub/ui/lib/portalTheme';
import { cn } from '@huntclub/ui/lib/utils';
import { useRef } from 'react';
import { mapBox } from './classes';
import { MapChrome, MapFloats } from './ClubMapChrome';
import { MapGround, MapMarks } from './ClubMapGround';
import { type ClubMapProps } from './clubMapProps';
import { MAP_SLOTS } from './slots';
import { useClubMap } from './useClubMap';

export function ClubMap(props: ClubMapProps) {
  const box = useRef<HTMLDivElement>(null);
  const map = useClubMap(props, box);
  const { surface, fingers, pinching } = map.gestures;
  const interactive = props.interactive ?? false;
  return (
    // Its own tooltips work wherever the map is drawn (the sign-in page has no shell).
    <TooltipProvider>
      <PortalTheme.Provider value={map.surfaces.theme}>
        <div
          ref={box}
          data-slot={MAP_SLOTS.map}
          data-moving={(map.autoHide.moving && !props.pinned) || undefined}
          data-covered={props.covered || undefined}
          // A light map (Hunt Topo's paper by day) needs the property line's stronger stroke.
          data-light={map.club.ground.light || undefined}
          data-interactive={interactive || undefined}
          // Its ground in the style's own background until the tiles arrive (UI review 2026-12-09).
          {...{ [MAP_STYLE_ATTRIBUTE]: map.drawing.style }}
          // Everything floating over it in the surfaces' theme (its ground sets the map's own).
          {...{ [THEME_ATTRIBUTE]: map.surfaces.theme }}
          className={cn(
            mapBox,
            // A map that pans and zooms owns every finger on it, on any layer and its chrome: a pinch
            // zooms the map, never the page, and no drag scrolls the page.
            interactive && 'touch-none [&_*]:touch-none',
            props.className,
          )}
          // Focus reaching the chrome (Tab from the map) brings it back.
          onFocus={(e) => {
            if ((e.target as Element) !== surface.current) map.autoHide.still();
          }}
          {...fingers}
          // A stand under a finger that pinched does not open (a click from a key still does).
          onClickCapture={(e) => {
            if (pinching() && e.detail > 0) e.stopPropagation();
          }}
        >
          <MapGround props={props} map={map} />
          <MapMarks props={props} map={map} />
          <MapFloats props={props} map={map} />
          {props.children}
          <MapChrome props={props} map={map} />
        </div>
      </PortalTheme.Provider>
    </TooltipProvider>
  );
}
