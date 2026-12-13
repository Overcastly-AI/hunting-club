// The states the screenshot shots open the app in: each map shot's state, the club map editor's
// opening and the chat thread (shots.ts lists the shots). Plain data, read by the app and the driver.
import type { CoverageCheck, SheetDetent } from '@huntclub/design';
import {
  chooseBasemap,
  DEFAULT_LAYER_CHOICES,
  LOCATION_POLICY_LABELS,
  switchOverlay,
  yourClubSees,
  zoneOccupiedLabel,
  type Bounds,
  type LayerChoices,
} from '@huntclub/shared';
import { SAMPLE_PROPERTY } from '@huntclub/shared/sample';

import type { ChatOpening } from '../chat/ChatScreen';
import type { EditorOpening } from '../club/edit/ClubMapEditor';
import { clubPackTitle } from '../club/mapPacks';
import type { RequestedPanel } from '../map/MapScreen';
import { SCREENSHOT_DM } from './sample';
import { SCREENSHOT_ZONE_ONLY } from './sampleRadio';

/**
 * Words a shot must show (a node's whole text in its layout dump), so a shot fed by the sample
 * data cannot pass while showing an empty state: the run fails without them.
 */
export interface ShotCheck {
  onScreen?: string;
}

/**
 * How a shot's map chrome coverage is held (CoverageCheck: to the budget, or reported only), or
 * `panel`: not measured, because the panel is a window of its own in front of the map and
 * `uiautomator dump` reads only the window in front.
 */
export type ShotCoverage = CoverageCheck | 'panel';

/**
 * One map state: checked in or not, the sheet's detent (peek unless set), an open panel, the
 * basemap and overlays (the defaults unless set), whether Dale's shared line from the direct
 * chat is on the map ("From chat with Dale B.") and whether the club is under Zone only (our
 * check-in and Dale's share only the zone: sample.ts SCREENSHOT_ZONE_ONLY).
 */
export interface MapShotState {
  checkedIn?: boolean;
  zoneOnly?: boolean;
  /** What the map frames in the open map (beside or above the sheet); else where it opens. */
  frame?: Bounds;
  detent?: SheetDetent;
  panel?: RequestedPanel;
  layers?: LayerChoices;
  chatShapes?: boolean;
}

/** Public land on (its legend chip folded on the map), over the default Aerial. */
const PUBLIC_LAND_ON = switchOverlay(DEFAULT_LAYER_CHOICES, 'publicLand', true);
/** Hybrid with public land and water on: the Layers sheet with overlays on, each row's opacity. */
const HYBRID_WITH_OVERLAYS = switchOverlay(chooseBasemap(PUBLIC_LAND_ON, 'hybrid'), 'water', true);

/**
 * The map's states the UI Director reviews (docs/DESIGN.md "Map chrome"): at rest, checked in,
 * the sheet at each detent, Ask for a Hand open, Layers open, its Saved on this phone page with
 * the club's map pack (the public site's map pack picture) and Log a harvest open (its harvest
 * log picture), each with the caption that goes with its file and how its coverage is held. At
 * rest the sheet is at peek too: sheet-peek names that state for the detent set. The raised sheet is over the budget by design (reported, as on
 * the web). The app has no drawing mode on the Map tab; drawing is the club map editor's.
 */
export const MAP_SHOTS = {
  map: { state: {}, caption: 'Map at rest', coverage: 'budget' },
  'checked-in': {
    state: { checkedIn: true },
    caption: 'Map, checked in at a stand',
    coverage: 'budget',
  },
  // A Zone only club (Location privacy): the half sheet says what the club sees of us, and Dale's
  // zone, framed above the sheet, is shaded as occupied with his name, never his dot; his stand
  // shows open (his check-in names none). The sheet is raised, so reported.
  'zone-only': {
    state: { checkedIn: true, zoneOnly: true, detent: 'half', frame: SCREENSHOT_ZONE_ONLY.frame },
    caption: `A ${LOCATION_POLICY_LABELS.zone} club, checked in: "${yourClubSees(SCREENSHOT_ZONE_ONLY.mine)}", and "${zoneOccupiedLabel(SCREENSHOT_ZONE_ONLY.hunter.zone, [SCREENSHOT_ZONE_ONLY.hunter.name])}" shaded on the map`,
    coverage: 'report',
    // The map sheet's own line (MapBottomSheet), in the shared words.
    onScreen: yourClubSees(SCREENSHOT_ZONE_ONLY.mine),
  },
  'sheet-peek': { state: { detent: 'peek' }, caption: 'Sheet at peek', coverage: 'budget' },
  'sheet-half': { state: { detent: 'half' }, caption: 'Sheet half open', coverage: 'report' },
  'sheet-full': {
    state: { detent: 'full' },
    caption: 'Sheet full open: the club name and Show less; no pill, stack or footer',
    coverage: 'report',
  },
  'ask-for-hand': {
    state: { checkedIn: true, panel: 'askForHand' },
    caption: 'Ask for a Hand open, checked in',
    coverage: 'panel',
  },
  layers: { state: { panel: 'layers' }, caption: 'Layers open', coverage: 'panel' },
  'map-pack': {
    state: { panel: 'savedMaps' },
    caption: "Layers, Saved on this phone: the club's map pack, downloaded",
    coverage: 'panel',
    // The Saved on this phone page's row for the club's map pack (LayersSheet): "Club map, Oak
    // Ridge Hunt Club", the sample property it covers.
    onScreen: clubPackTitle({ propertyName: SAMPLE_PROPERTY.name }),
  },
  'log-harvest': {
    state: { checkedIn: true, panel: 'harvest' },
    caption: 'Log a harvest open, checked in',
    coverage: 'panel',
  },
  'public-land': {
    state: { layers: PUBLIC_LAND_ON },
    caption: 'Public land on: its legend folded to one line, not a right to hunt',
    coverage: 'budget',
  },
  'layers-overlays': {
    state: { panel: 'layers', layers: HYBRID_WITH_OVERLAYS },
    caption: 'Layers open on Hybrid, with public land and water on',
    coverage: 'panel',
  },
  'chat-shapes': {
    state: { chatShapes: true },
    caption: `A direct chat's shared line on the map: From chat with ${SCREENSHOT_DM.name}`,
    coverage: 'budget',
  },
} as const satisfies Record<
  string,
  { state: MapShotState; caption: string; coverage: ShotCoverage } & ShotCheck
>;
export type MapShotName = keyof typeof MAP_SHOTS;

/** The state a map shot's `shot` param names; none for any other value. */
export const mapShotState = (shot: string | undefined): MapShotState | undefined =>
  shot !== undefined && shot in MAP_SHOTS ? MAP_SHOTS[shot as MapShotName].state : undefined;

/**
 * The club map editor as the sample club's admin (PRs 128 and 134): at rest (on Hybrid, with its
 * Layers, Find me and Search group), then each editor it opens as an admin reaches it (the
 * property line, a new stand at the cross, the North 40 zone), all held to the budget as the
 * web's editors are; and Search for a place open (a panel over the map, reported only).
 */
export const EDITOR_SHOTS = {
  editor: {
    opening: null,
    caption: 'Club map editor at rest on Hybrid: the property, zones and stands, with place names',
    coverage: 'budget',
  },
  'editor-line': {
    opening: { kind: 'property' },
    caption: 'Club map editor: the property',
    coverage: 'budget',
  },
  'editor-stand': {
    opening: { kind: 'stand' },
    caption: 'Club map editor: placing a new stand at the cross',
    coverage: 'budget',
  },
  'editor-zone': {
    opening: { kind: 'zone', name: SAMPLE_PROPERTY.zones.north.name },
    caption: `Club map editor: the ${SAMPLE_PROPERTY.zones.north.name} zone`,
    coverage: 'budget',
  },
  'editor-search': {
    opening: { kind: 'search' },
    caption: 'Club map editor: Search for a place, to find the land',
    coverage: 'panel',
  },
} as const satisfies Record<
  string,
  { opening: EditorOpening | null; caption: string; coverage: ShotCoverage }
>;
export type EditorShotName = keyof typeof EDITOR_SHOTS;

/** What an editor shot's `shot` param opens the editor on; none at rest or for any other value. */
export const editorShotOpening = (shot: string | undefined): EditorOpening | undefined =>
  shot !== undefined && shot in EDITOR_SHOTS
    ? (EDITOR_SHOTS[shot as EditorShotName].opening ?? undefined)
    : undefined;

/**
 * Chat in Dale's direct thread (the sample's shared line): with its Share on map menu open, and
 * with his shape's bubble.
 */
export const CHAT_SHOTS = {
  'chat-share-menu': {
    opening: { peer: SCREENSHOT_DM.node, attaching: true },
    caption: `Chat with ${SCREENSHOT_DM.name}: the Share on map menu open`,
  },
  'chat-shape': {
    opening: { peer: SCREENSHOT_DM.node, attaching: false },
    caption: `Chat with ${SCREENSHOT_DM.name}: his shared line, with Show on map`,
  },
} as const satisfies Record<string, { opening: ChatOpening; caption: string }>;
export type ChatShotName = keyof typeof CHAT_SHOTS;

/** The direct thread a chat shot opens on; none for any other value. */
export const chatShotOpening = (shot: string | undefined): ChatOpening | undefined =>
  shot !== undefined && shot in CHAT_SHOTS ? CHAT_SHOTS[shot as ChatShotName].opening : undefined;
