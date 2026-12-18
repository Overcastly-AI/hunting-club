// Club API route paths: one definition for the Lambda router (packages/api) and the
// clients (app, web admin). `:name` segments are UUID parameters.

export const API_PATHS = {
  plans: '/plans',
  /** DELETE: the signed-in account and what the club service keeps about it (account.ts). */
  me: '/me',
  myClubs: '/me/clubs',
  clubs: '/clubs',
  club: '/clubs/:clubId',
  members: '/clubs/:clubId/members',
  member: '/clubs/:clubId/members/:userId',
  memberAccess: '/clubs/:clubId/members/:userId/access',
  invites: '/clubs/:clubId/invites',
  invite: '/clubs/:clubId/invites/:inviteId',
  redeemInvite: '/invites/redeem',
  properties: '/clubs/:clubId/properties',
  property: '/clubs/:clubId/properties/:id',
  stands: '/clubs/:clubId/stands',
  stand: '/clubs/:clubId/stands/:id',
  zones: '/clubs/:clubId/zones',
  zone: '/clubs/:clubId/zones/:id',
  /**
   * Zones under their name from before zones (areas), served by the same handlers while app
   * versions that call them are in use. Clients use `zones`.
   */
  oldAppZones: '/clubs/:clubId/areas',
  oldAppZone: '/clubs/:clubId/areas/:id',
  harvests: '/clubs/:clubId/harvests',
  harvest: '/clubs/:clubId/harvests/:id',
  mapPacks: '/clubs/:clubId/map-packs',
  secret: '/clubs/:clubId/secret',
  subscription: '/clubs/:clubId/subscription',
  entitlement: '/clubs/:clubId/entitlement',
  checkout: '/clubs/:clubId/checkout',
  billingPortal: '/clubs/:clubId/billing-portal',
  /** A street address for the club's map, through the Census (geocode.ts; `?q=` the address). */
  geocode: '/clubs/:clubId/geocode',
  /** Whether the caller is an operator (the product owner): the web's Operator area shows. */
  operatorMe: '/operator/me',
  /** Operators only: the site's contact messages, newest first (`?cursor=` the next page). */
  operatorContactMessages: '/operator/contact-messages',
  /** Operators only: the site's visit counts per day and page, and top referrers (`?days=`). */
  operatorSiteVisits: '/operator/site-visits',
  /** Operators only: GET the clubs on a complimentary plan; POST grants one (product item 9). */
  operatorCompPlans: '/operator/comp-plans',
  /** Operators only: the latest daily and weekly metrics snapshots and their METRICS block. */
  operatorMetrics: '/operator/metrics',
} as const;

export type ApiPath = (typeof API_PATHS)[keyof typeof API_PATHS];

/** Fills `:param` segments (URI-encoded). Throws if one is missing. */
export function apiPath(template: ApiPath, params: Record<string, string> = {}): string {
  return template.replace(/:(\w+)/g, (_, name: string) => {
    const value = params[name];
    if (value === undefined) throw new Error(`missing path parameter ${name}`);
    return encodeURIComponent(value);
  });
}
