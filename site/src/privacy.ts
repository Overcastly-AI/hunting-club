// What the site says about privacy, in one place: the home page's privacy section, /about, the
// FAQ and /privacy's meta description. "No live location history" is Overcastly Legal's wording (launch
// order S2): a harvest a member shares with the club keeps its pin in the club's log. The Privacy
// Policy itself is Legal's document (@huntclub/shared legalPrivacy), versioned on its own.

/** Legal's words for what is kept of where you have been. */
export const NO_LIVE_LOCATION_HISTORY = 'no live location history';

/** Free hunters and our servers. */
export const NO_ACCOUNT =
  'Free hunters have no account, and nothing about them is stored on our servers.';

/**
 * When your location is shared, as the Privacy Policy says it: while you are checked in, or while
 * your Ask for a Hand is open (which needs no check-in).
 */
export const SHARED_WHILE = 'while checked in or asking for a hand';

/** Where your location goes, and for how long. */
export const LOCATION_SHARED = `Your location is shared only with your party or club, only ${SHARED_WHILE}, and there is ${NO_LIVE_LOCATION_HISTORY}.`;
