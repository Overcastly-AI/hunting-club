// Length limits that light code outside the schemas needs too (the public site's /join
// script reads the club name from an invite link). No dependencies, so any bundle can import it.

/** Longest club name, in characters (the club schema and the invite link's club name). */
export const CLUB_NAME_MAX = 80;

/** Most minutes after sunset an admin may set the overdue alert (the club schema and its fields). */
export const OVERDUE_GRACE_MAX_MINUTES = 720;

/** Longest stand or zone name, in characters (the place schemas and the editors' name fields). */
export const PLACE_NAME_MAX = 60;

/**
 * Most properties one club may have, each with its own map pack and build (docs/SPEC.md
 * "Properties"; proposed default, open question 4 of docs/research/properties-zones-privacy).
 */
export const PROPERTIES_PER_CLUB_MAX = 20;

/**
 * Most deeded acres an admin may type for one property (the largest US ranches are under a
 * million). Bounded so a club's acreage, the sum of its properties', stays a readable, finite
 * number: a huge one summed to Infinity, which JSON sends as null and every client then refused.
 */
export const PROPERTY_ACRES_MAX = 1_000_000;

/**
 * Most clubs one account may create (POST /clubs; the club API refuses more with club_limit). Each
 * club's free trial is also once per creating account (docs/SPEC.md "Setting up a club").
 */
export const CLUBS_PER_USER_MAX = 3;

/**
 * Caps on a drawn shape (a GeoJSON Polygon or MultiPolygon: a property line or a zone), checked by
 * the polygon schema (fields.ts) on every request and read. They keep a property or zone item far
 * under DynamoDB's 400 KB item limit: `positions` [lon, lat] pairs take some 25 bytes each stored,
 * about 50 KB at the cap, whatever the rings.
 */
export const SHAPE_LIMITS = {
  /** Corners in one ring (outer ring or hole); its closing repeat comes on top. */
  ringCorners: 500,
  /** Rings in one polygon: its outer ring and its holes. */
  rings: 10,
  /** Polygons in one MultiPolygon. */
  parts: 10,
  /** [lon, lat] positions in the whole shape, every ring and part counted. */
  positions: 2_000,
} as const;

/**
 * Largest club API request body, in bytes: a shape at SHAPE_LIMITS is under 100 KB of JSON, and
 * a body this size still fits one DynamoDB item (400 KB). A bigger body is refused as invalid.
 */
export const REQUEST_BODY_MAX_BYTES = 256 * 1024;
