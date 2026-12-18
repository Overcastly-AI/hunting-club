/**
 * Shared fixtures for the DynamoDB Local tests (the port of supabase's
 * tests.seed_two_clubs() and friends). Every test file builds its world here
 * instead of writing items by hand. Each world gets its own fresh table.
 */
import { randomUUID } from 'node:crypto';
import { CreateTableCommand } from '@aws-sdk/client-dynamodb';
import {
  type MapPack,
  type Polygon,
  type InviteCreate,
  type MemberRole,
  type StripeEventApply,
  type SubscriptionStatus,
} from '@huntclub/shared';
import { SERVICE } from '../actor';
import { CLUB_STANDARD_PLAN_ID } from '../plans';
import { createTableInput } from '../localTable';
import { keyOf, POLYGON, profile } from './fixtures';
import { WorldTable } from './worldTable';

export {
  box,
  DYNAMODB_ENDPOINT,
  expectCode,
  keyOf,
  MemoryPackFiles,
  POLYGON,
  profile,
  refusal,
  TestClock,
} from './fixtures';

/**
 * A test world: clubs, members, properties and the rest built by name on a WorldTable it owns, whose
 * table, clock, users and raw reads and writes it passes through for the tests.
 */
export class World {
  // The table's state and stores, shared with it.
  readonly tableName: WorldTable['tableName'];
  readonly clock: WorldTable['clock'];
  readonly packFiles: WorldTable['packFiles'];
  readonly raw: WorldTable['raw'];
  readonly data: WorldTable['data'];
  readonly operatorSubs: WorldTable['operatorSubs'];
  readonly internalAccounts: WorldTable['internalAccounts'];
  readonly profiles: WorldTable['profiles'];

  // The table's users and reads and writes below the schemas, bound to it.
  readonly user: WorldTable['user'];
  readonly as: WorldTable['as'];
  readonly deleteSignIn: WorldTable['deleteSignIn'];
  readonly signUp: WorldTable['signUp'];
  readonly userHash: WorldTable['userHash'];
  readonly eventItemsOf: WorldTable['eventItemsOf'];
  readonly eventsOn: WorldTable['eventsOn'];
  readonly billingItem: WorldTable['billingItem'];
  readonly makeOperator: WorldTable['makeOperator'];
  readonly siteForms: WorldTable['siteForms'];
  readonly pageViews: WorldTable['pageViews'];
  readonly storeClubFields: WorldTable['storeClubFields'];
  readonly storePropertyFields: WorldTable['storePropertyFields'];
  readonly storeZoneFields: WorldTable['storeZoneFields'];
  readonly storeMemberFields: WorldTable['storeMemberFields'];
  readonly interceptBefore: WorldTable['interceptBefore'];
  readonly destroy: WorldTable['destroy'];

  private readonly clubs = new Map<string, string>();
  private readonly properties = new Map<string, string>();

  private constructor(table: WorldTable) {
    this.tableName = table.tableName;
    this.clock = table.clock;
    this.packFiles = table.packFiles;
    this.raw = table.raw;
    this.data = table.data;
    this.operatorSubs = table.operatorSubs;
    this.internalAccounts = table.internalAccounts;
    this.profiles = table.profiles;
    this.user = table.user.bind(table);
    this.as = table.as.bind(table);
    this.deleteSignIn = table.deleteSignIn.bind(table);
    this.signUp = table.signUp.bind(table);
    this.userHash = table.userHash.bind(table);
    this.eventItemsOf = table.eventItemsOf.bind(table);
    this.eventsOn = table.eventsOn.bind(table);
    this.billingItem = table.billingItem.bind(table);
    this.makeOperator = table.makeOperator.bind(table);
    this.siteForms = table.siteForms.bind(table);
    this.pageViews = table.pageViews.bind(table);
    this.storeClubFields = table.storeClubFields.bind(table);
    this.storePropertyFields = table.storePropertyFields.bind(table);
    this.storeZoneFields = table.storeZoneFields.bind(table);
    this.storeMemberFields = table.storeMemberFields.bind(table);
    this.interceptBefore = table.interceptBefore.bind(table);
    this.destroy = table.destroy.bind(table);
  }

  /** A new empty table with the placeholder plans seeded. */
  static async create(): Promise<World> {
    const world = new World(new WorldTable(`club-data-test-${randomUUID()}`));
    await world.raw.send(new CreateTableCommand(createTableInput(world.tableName)));
    await world.data.seedPlans(SERVICE);
    return world;
  }

  club(name: string): string {
    const id = this.clubs.get(name);
    if (!id) throw new Error(`unknown test club ${name}`);
    return id;
  }

  /** A provisioned club: club, first admin and a Stripe-synced subscription. */
  async createClub(
    name: string,
    adminName: string,
    options: { plan?: string; status?: SubscriptionStatus } = {},
  ): Promise<string> {
    const clubId = await this.provisionClub(name, adminName);
    await this.startPlan(clubId, options);
    return clubId;
  }

  /** A club and its first admin, before any Checkout (no subscription yet). */
  async provisionClub(name: string, adminName: string): Promise<string> {
    const club = await this.data.createClub(SERVICE, {
      club: { name },
      admin: { userId: this.user(adminName), ...profile(adminName) },
    });
    this.clubs.set(name, club.id);
    return club.id;
  }

  /** The club's Stripe-synced subscription (active on the standard plan unless told otherwise). */
  async startPlan(clubId: string, options: { plan?: string; status?: SubscriptionStatus } = {}) {
    await this.data.applyStripeEvent(
      SERVICE,
      this.stripeSync(clubId, {
        ...(options.plan ? { planId: options.plan } : {}),
        ...(options.status ? { status: options.status } : {}),
      }),
    );
  }

  /**
   * A Stripe webhook sync (applyStripeEvent input) with a fresh event id: by default the
   * club's own subscription (sub_<club>, customer cus_<club>), active on the standard
   * plan and paid through a year. Pass `stripeSubscriptionId` for a club's second one.
   */
  stripeSync(clubId: string, overrides: Partial<StripeEventApply> = {}): StripeEventApply {
    const subscriptionId = overrides.stripeSubscriptionId ?? `sub_${clubId}`;
    return {
      eventId: `evt_${randomUUID().replaceAll('-', '')}`,
      clubId,
      stripeCustomerId: subscriptionId.replace(/^sub_/, 'cus_'),
      stripeSubscriptionId: subscriptionId,
      planId: CLUB_STANDARD_PLAN_ID,
      status: 'active',
      paidThrough: this.clock.inDays(365),
      ...overrides,
    };
  }

  addMember(clubName: string, name: string, role: MemberRole = 'member', expiresAt?: string) {
    return this.data.addMember(SERVICE, this.club(clubName), {
      userId: this.user(name),
      ...profile(name),
      role,
      ...(expiresAt ? { expiresAt } : {}),
    });
  }

  /** A property of the club (its line POLYGON unless given), by name for `property`. */
  async createProperty(clubName: string, name: string, boundary: Polygon = POLYGON) {
    const property = await this.data.createProperty(SERVICE, this.club(clubName), {
      name,
      boundary,
    });
    this.properties.set(name, property.id);
    return property;
  }

  property(name: string): string {
    const id = this.properties.get(name);
    if (!id) throw new Error(`unknown test property ${name}`);
    return id;
  }

  /** A ready map pack of the property, its files in packFiles as the builder writes them. */
  async readyPack(clubName: string, propertyId: string): Promise<MapPack> {
    const clubId = this.club(clubName);
    const pack = await this.data.startMapPackBuild(SERVICE, clubId, {
      propertyId,
      bounds: [-90, 40, -89.99, 40.01],
      minZoom: 8,
      maxZoom: 15,
      source: 'usgs-topo',
    });
    this.packFiles.storePack(clubId, pack.id);
    return this.data.finishMapPack(SERVICE, clubId, pack.id, {
      sizeBytes: 1,
      builtAt: this.clock.inDays(0),
    });
  }

  /** A zone of the club (its shape POLYGON, its property's whole line, unless given). */
  createZone(clubName: string, name: string, boundary: Polygon = POLYGON) {
    return this.data.createZone(SERVICE, this.club(clubName), { name, boundary });
  }

  /** A stand on POLYGON's line (so in a zone of that shape: a stand's zone is where it stands). */
  createStand(clubName: string, name: string) {
    return this.data.createStand(SERVICE, this.club(clubName), {
      name,
      type: 'tree_stand',
      lat: 40.005,
      lon: -89.995,
    });
  }

  createHarvest(clubName: string, hunter: string, shared: boolean) {
    return this.data.createHarvest(this.as(hunter), this.club(clubName), {
      species: 'whitetail',
      sex: 'male',
      harvestedAt: this.clock.inDays(0),
      shared,
    });
  }

  async createInvite(clubName: string, invite: Partial<InviteCreate> = {}): Promise<string> {
    const created = await this.data.createInvite(SERVICE, this.club(clubName), {
      expiresAt: this.clock.inDays(7),
      ...invite,
    });
    return created.token;
  }

  /**
   * The standard world used by most tests:
   *   club "Oak Ridge": admin "ada", member "max", guest "gus" (valid pass),
   *                     expired guest "eve", property "Home Farm", zone "North 40",
   *                     stand "Creek Stand"
   *   club "Pine Hollow": admin "pat" (an outsider to Oak Ridge), property "Pine Lease",
   *                     stand "Ridge Ladder"
   *   "nora": signed-in user in no club
   *   both clubs have a radio key
   */
  static async seedTwoClubs(): Promise<World> {
    const world = await World.create();
    await world.createClub('Oak Ridge', 'ada');
    await world.createClub('Pine Hollow', 'pat');
    await world.addMember('Oak Ridge', 'max');
    await world.addMember('Oak Ridge', 'gus', 'guest', world.clock.inDays(1));
    await world.addMember('Oak Ridge', 'eve', 'guest', world.clock.inDays(-1));
    await world.createProperty('Oak Ridge', 'Home Farm');
    await world.createProperty('Pine Hollow', 'Pine Lease');
    await world.createZone('Oak Ridge', 'North 40');
    await world.createStand('Oak Ridge', 'Creek Stand');
    await world.createStand('Pine Hollow', 'Ridge Ladder');
    world.user('nora');
    await world.data.setClubSecret(SERVICE, world.club('Oak Ridge'), keyOf('ab'));
    await world.data.setClubSecret(SERVICE, world.club('Pine Hollow'), keyOf('cd'));
    return world;
  }
}

/**
 * This test file's world, seeded before its tests (`seed`, two clubs by default) and destroyed
 * after them. Usable at module level: it stands in for the world its `beforeAll` makes.
 */
export function seededWorld(seed: () => Promise<World> = () => World.seedTwoClubs()): World {
  let current: World | undefined;
  beforeAll(async () => {
    current = await seed();
  });
  afterAll(() => current?.destroy());
  return new Proxy({} as World, {
    get(_, name) {
      if (!current) throw new Error('the world is seeded in beforeAll: use it in a test or hook');
      const value: unknown = Reflect.get(current, name, current);
      return typeof value === 'function' ? value.bind(current) : value;
    },
  });
}
