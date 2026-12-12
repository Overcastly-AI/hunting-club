// What a page gives ClubMap: what it draws, how it is moved and what it opens.
import { type Rect } from '@huntclub/design';
import { type BasemapId, type Bounds, type LayerChoices } from '@huntclub/shared';
import { type ReactNode } from 'react';
import type { ClubApi } from '../api/types';
import { type Size } from '../components/useElementSize';
import { type ReadyPack } from './packProtocol';
import { type Insets } from './plan';
import {
  type MapEmpty,
  type MapFrame,
  type PlanProperty,
  type PlanStand,
  type PlanZone,
  type StandHold,
  type StandMenu,
} from './mapTypes';

export interface ClubMapProps {
  /** The club's properties: every line drawn, each named with its acreage. */
  properties?: readonly PlanProperty[];
  /**
   * The property picked (its name tapped on the map, or its row in a list beside it): Fit
   * property fits it alone, and the map fits it when it is picked. Null: all of them.
   */
  selectedPropertyId?: string | null;
  /** A tap on a property's name: picks it (or, on the picked one, none: null). */
  onPropertySelect?: (propertyId: string | null) => void;
  zones: readonly PlanZone[];
  stands: readonly PlanStand[];
  /** What the picture shows, for screen readers (the lists on the page carry the detail). */
  label: string;
  /** Room kept clear for plates floating over the map, in px (or worked out from the map's size). */
  insets?: Partial<Insets> | ((size: Size) => Partial<Insets>);
  /** Hide the stands' name plates and the zones' names (the small maps beside a list). */
  compact?: boolean;
  /** The club's own map packs under the plan, one per property (none: empty). */
  packs?: readonly ReadyPack[];
  /**
   * The layer choices this browser remembers (`useClubBasemap`): the catalog's style for its
   * basemap and overlays under the plan (over the pack, which shows if the hosts cannot be
   * reached). Without it the map draws only the pack on its ground, and its Layers switches last
   * while it is open.
   */
  layers?: LayerChoices | null;
  /** With `layers`: Layers offers the basemaps too, and every change comes here. */
  onLayersChange?: (layers: LayerChoices) => void;
  /** The basemaps with a ready club map pack (their Layers badge reads Offline). */
  savedBasemaps?: readonly BasemapId[];
  /** Pans and zooms, with the map's own controls; with nothing to fit, starts over the lower 48. */
  interactive?: boolean;
  /** A tap on the map's ground (not a drag): where it was, in [lon, lat]. Pins the view. */
  onMapClick?: (at: [number, number]) => void;
  /** Layers drawn over the map, with its projection (the property line editor). */
  overlay?: (frame: MapFrame) => ReactNode;
  /**
   * Room taken along the map's bottom edge by a bar over it, in px (or worked out from the
   * map's size): the scale bar, the credit and the map's controls stay above it.
   */
  footer?: number | ((size: Size) => number);
  /**
   * Beside a side sheet (a phone on its side), how far right the footer line sits, px
   * (`sheetLayout`'s `footer.shift`): its credit is fitted to the room left beside the sheet.
   */
  footerShift?: number;
  className?: string;
  /** Plates floating over the map. */
  children?: ReactNode;
  /** Shown over the ground when there is nothing to draw yet (null: nothing, e.g. still loading). */
  empty?: MapEmpty | null;
  /**
   * With `interactive`, once what it draws has loaded: with no ground to open on, the map asks
   * the admin to find their land (search, or use my location) until it is moved or closed.
   */
  findLand?: boolean;
  /**
   * Makes each stand a button (tap, Enter or Space) that calls this with it, e.g. to open its
   * details. Without it the stands are part of the picture.
   */
  onStandSelect?: (stand: PlanStand) => void;
  /** The stand whose details are open: its marker is drawn as the selected item. */
  selectedStandId?: string | null;
  /**
   * A stand and a zone lit up from elsewhere (their row in a list beside the map): the stand's
   * marker is ringed and its name shows at any zoom; the zone's outline is drawn solid.
   */
  hotStandId?: string | null;
  hotZoneId?: string | null;
  /** The pointer or focus reaching a stand on the map, and leaving it (null). With onStandSelect. */
  onStandHover?: (stand: PlanStand | null) => void;
  /**
   * Club admins at rest, with onStandSelect: a hold on a stand (or a right-click) picks it up to
   * move it, or opens its menu (StandHold, the shared standMove.ts).
   */
  standHold?: StandHold | undefined;
  /** A stand's menu (Move, Edit, Delete), floating beside it; a tap on the map or Esc closes it. */
  standMenu?: StandMenu | null | undefined;
  /** Makes each zone's name a button that calls this with it (an admin edits the zone). */
  onZoneSelect?: (zone: PlanZone) => void;
  /** The pointer or focus reaching a zone's name on the map, and leaving it. With onZoneSelect. */
  onZoneHover?: (zone: PlanZone | null) => void;
  /**
   * Brings a point into the open map once per `key` (what an editor opened): across the middle,
   * halfway between `top` px (a plate's bottom) and the footer. `top` 0 waits for it. With
   * `ifHidden`, only when the point is not in the open map already.
   */
  focus?: { key: string; at: [number, number]; top: number; ifHidden?: boolean } | null;
  /**
   * Fits `bounds` (the property) into the open map once per `key` (an editor opened), within
   * the insets and above the footer, so what is drawn on fills the map. Then `focus` moves the
   * map only if its point is not already in the open map.
   */
  fit?: { key: string; bounds: Bounds } | null;
  /** Editing on the map (docs/DESIGN.md "Map chrome" 7): the icon stack hides. */
  editing?: boolean;
  /** A sheet covers the map (its full detent): the pill, the stack and the footer line hide. */
  covered?: boolean;
  /**
   * What the sheet and its footer line's row take of the map (`sheetCovers`), px: the names give
   * way to it, so none sits on the sheet.
   */
  sheetRects?: readonly Rect[];
  /** The chrome never fades while the map moves (an alert, a quiet mesh, near an overdue time). */
  pinned?: boolean;
  /** A quiet backdrop (web sign-in): the basemap dimmed into the plain ground. */
  backdrop?: boolean;
  /** With `interactive`: Search for a place looks up a street address here (ClubApi.searchAddress). */
  searchAddress?: ClubApi['searchAddress'];
}
