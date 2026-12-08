// Length limits that light code outside the schemas needs too (the public site's /join
// script reads the club name from an invite link). No dependencies, so any bundle can import it.

/** Longest club name, in characters (the club schema and the invite link's club name). */
export const CLUB_NAME_MAX = 80;

/** Longest stand or area name, in characters (the place schemas and the editors' name fields). */
export const PLACE_NAME_MAX = 60;

/**
 * Most properties one club may have, each with its own map pack and build (docs/SPEC.md
 * "Properties"; proposed default, open question 4 of docs/research/properties-zones-privacy).
 */
export const PROPERTIES_PER_CLUB_MAX = 20;
