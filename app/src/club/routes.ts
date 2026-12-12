/** Expo Router paths of the club screens (src/app/sign-in.tsx, src/app/join.tsx, src/app/club-map.tsx, src/app/club-details.tsx, src/app/members.tsx). */
export const SIGN_IN_ROUTE = '/sign-in';
/** The Club tab (src/app/(tabs)/party.tsx): where club screens return when there is no back. */
export const CLUB_TAB_ROUTE = '/party';
export const JOIN_ROUTE = '/join';
/** The club map editor (src/app/club-map.tsx), club admins only; `clubId` names the club. */
export const CLUB_MAP_ROUTE = '/club-map';
/**
 * A club's settings (src/app/club-details.tsx): for its admins its name, radio region, overdue
 * alert and location sharing, then Leave club and Delete club; for a member, Leave club.
 * `clubId` names the club.
 */
export const CLUB_DETAILS_ROUTE = '/club-details';
/** A club's roster (src/app/members.tsx), everyone in the club; `clubId` names the club. */
export const MEMBERS_ROUTE = '/members';
/** The clubhouse board (src/app/board.tsx), the club's wall tablet in Board mode. */
export const BOARD_ROUTE = '/board';
