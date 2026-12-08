/**
 * Public land's fills (docs/research/map-layers-2026-12-05.md "Acceptance criteria": separable for
 * deuteranopia, readable over aerial in sun). PAD-US's own renderer has twenty manager colours,
 * several of them all but one colour to a deutan eye (Forest Service and private conservation,
 * county and city, tribal and joint or unknown), so the map asks the service to draw our own
 * renderer instead (`dynamicLayers`, @huntclub/shared maps.ts) with these six classes, grouped
 * by who manages the land, as a hunter asks it.
 *
 * Every pair is at least 15 apart (CIEDE2000) in normal vision and under deutan, protan and tritan
 * simulation (Machado 2009 at full severity; scripts/__tests__/publicLand.test.ts holds it), and
 * none is blaze orange, the zone violet or the shared-mark pink. Each fill is visible as a light
 * wash at the Medium opacity over timber, fields and paper, and each edge clearly. Federal is the gold hunters know from BLM maps and
 * state the blue of state maps; local is a pale aqua, tribal a rust, conservation groups and
 * private conservation land a deep plum, and other or unknown a neutral grey.
 *
 * Imagery, not interface: the same in both themes. Self-contained (no imports), so the layer
 * catalog in @huntclub/shared reads it as `@huntclub/design/publicLand`.
 */
export const PUBLIC_LAND_CLASSES = [
  'federal',
  'state',
  'local',
  'tribal',
  'conservation',
  'other',
] as const;
export type PublicLandClass = (typeof PUBLIC_LAND_CLASSES)[number];

export const publicLand = {
  colors: {
    federal: '#F2D21B',
    state: '#3D80D6',
    local: '#8FD8CE',
    tribal: '#A0482C',
    conservation: '#57105F',
    other: '#7E7E7E',
  } satisfies Record<PublicLandClass, string>,
  /**
   * The fill inside a parcel at the layer's default strength (Layers' Medium), as a share of its
   * colour: a light wash, so the aerial's timber, fields and edges read through it (UI review
   * 2026-12-08: 39% hid the imagery). The edge, drawn whole in the colour, marks where public
   * ground meets private. Low and Full scale both from here (mapStyle.ts).
   */
  fillOpacity: 0.18,
  /** The edge's width on screen, px: a crisp line, not a band (UI review 2026-12-08). */
  edgeWidth: 1.5,
} as const;
