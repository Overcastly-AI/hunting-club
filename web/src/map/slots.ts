// The club map's parts by name (shadcn's `data-slot`): one list for the components that draw
// them, the tests that find them and the browser checks (scripts/shoot.ts) that measure them.
// States are data attributes beside the slot (`data-selected`, `data-moving`, `data-detent`).

export const MAP_SLOTS = {
  /** The map's root box (ClubMap). */
  map: 'map',
  /**
   * The ground: MapLibre's picture and what it pins on it, the map that takes taps, drags, the
   * wheel and the arrow keys; `data-line` and `data-hot-zone` say where it draws the property
   * line and the lit-up zone, px.
   */
  ground: 'map-ground',
  /** A layer over the map: an editor's corners and handles, the stand being placed. */
  layer: 'map-layer',
  /**
   * The ground MapLibre draws under the picture (engine.ts): the style and the club's pack;
   * `data-idle` once every tile of its view has loaded (the shoot waits for it).
   */
  basemap: 'map-basemap',
  /** A basemap's thumbnail in Layers: a still render of its style in the map's theme. */
  basemapThumb: 'map-basemap-thumb',
  basemapGrid: 'map-basemap-grid',
  /** A stand or a zone's name MapLibre pins to its place, flat or on the terrain (ClubMarkers). */
  groundMarker: 'map-ground-marker',
  /** An overlay's row in Layers, and its second line (the badge beside the source line). */
  layerRow: 'map-layer-row',
  layerSecondLine: 'map-layer-second-line',
  /** An overlay's row on: its opacity steps across the row, Legend on its own line under them. */
  layerExpanded: 'map-layer-expanded',
  /** Layers' Map data line: the short credit, and the full one on request. */
  mapData: 'map-data',
  zone: 'map-zone',
  /** A zone's light halo, under its dashed edge. */
  zoneHalo: 'map-zone-halo',
  /** A zone's dashed edge and wash. */
  zoneEdge: 'map-zone-edge',
  zoneLabel: 'map-zone-label',
  zoneButton: 'map-zone-button',
  propertyLine: 'property-line',
  propertyCasing: 'property-line-casing',
  stand: 'stand-marker',
  standBox: 'stand-box',
  standHit: 'stand-hit',
  standLabel: 'stand-label',
  footer: 'map-footer',
  /** The scale bar's and its length's translucent backing (mapChrome.scale.backing). */
  scaleBacking: 'map-scale-backing',
  credit: 'map-credit',
  /** The legend chips of the layers on, bottom left over the footer line (one `data-legend` each). */
  legend: 'map-legend',
  empty: 'map-empty',
  standPicker: 'stand-picker',
  /** A stand's menu (Move, Edit, Delete), beside it. */
  standMenu: 'stand-menu',
  /** The right edge's joined icon group, and the Layers popover it opens. */
  controls: 'map-controls',
  layers: 'map-layers',
  locateNote: 'map-locate-note',
  /** Your dot from Find me (the group, the dot itself), and its accuracy ring. */
  you: 'map-you',
  youDot: 'map-you-dot',
  youAccuracy: 'map-you-accuracy',
  youAccuracyCasing: 'map-you-accuracy-casing',
  /** The club's map pack could not be read: the map shows without it (PACK_UNREADABLE). */
  packNote: 'map-pack-note',
  /** Find your land, and Search for a place (PlaceSearch). */
  placeSearch: 'map-place-search',
  pill: 'map-pill',
  pillNext: 'map-pill-next',
  conditions: 'conditions-card',
  editPill: 'edit-pill',
  sheet: 'map-sheet',
  sheetHandle: 'map-sheet-handle',
  sheetGrabber: 'map-sheet-grabber',
  sheetBody: 'map-sheet-body',
  /** My club: the page and the desktop side panel. */
  clubView: 'club-view',
  clubPanel: 'club-panel',
  placesAdd: 'places-add',
  needsYouText: 'needs-you-text',
  /** Editors (PropertyLineEditor, StandEditor). */
  drawCorner: 'draw-corner',
  /** A closed shape's move handle, at its middle. */
  drawHandle: 'draw-handle',
  drawDot: 'draw-dot',
  drawHit: 'draw-hit',
  drawLine: 'draw-line',
  drawCross: 'draw-cross',
  drawBar: 'draw-bar',
  /** A draw tool's short name, under its icon. */
  drawToolName: 'draw-tool-name',
  drawCount: 'draw-count',
  drawPanel: 'draw-panel',
  drawFields: 'draw-fields',
  standDraft: 'stand-draft',
  standFact: 'stand-fact',
} as const;

export type MapSlot = keyof typeof MAP_SLOTS;

/** A CSS selector for one part: `slot('stand')` → `[data-slot="stand-marker"]`. */
export const slot = (name: MapSlot) => `[data-slot="${MAP_SLOTS[name]}"]`;
