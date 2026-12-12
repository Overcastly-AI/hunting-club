/**
 * Shared fixtures for the DynamoDB Local tests (the port of supabase's
 * tests.seed_two_clubs() and friends). Every test file builds its world here
 * instead of writing items by hand. Each world gets its own fresh table.
 */
import { randomUUID } from 'node:crypto';
import { CreateTableCommand, DeleteTableCommand, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { createHmac } from 'node:crypto';
import {
  DynamoDBDocumentClient,
  GetCommand,
  QueryCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import {
  DAY_MS,
  type ClubApiError,
  HOSTED_ARCHIVES,
  hostedArchivePackKey,
  type MapPack,
  mapPackKey,
  propertyLinePolygon,
  type Polygon,
  type InviteCreate,
  type MemberRole,
  type StripeEventApply,
  type SubscriptionStatus,
} from '@huntclub/shared';
import { type Actor, SERVICE, userActor } from '../actor';
import { createClubData, type ClubData } from '../index';
import { DOCUMENT_CLIENT_OPTIONS, setFields } from '../db';
import { ATTR, GSI1, gsi1Keys, keys } from '../items';
import type { UserProfile } from '../productEvents';
import type { PackFileStore } from '../packFiles';
import { CLUB_STANDARD_PLAN_ID } from '../plans';
import { createTableInput } from '../localTable';
import { createPageViewStore, type PageViewStore } from '../siteAnalytics';
import { createSiteFormStore, type SiteFormStore } from '../siteForms';

/** The test userHash key (production's is an SSM SecureString). */
const EVENT_USER_KEY = new Uint8Array(32).fill(9);

export const DYNAMODB_ENDPOINT = process.env.DYNAMODB_ENDPOINT ?? 'http://localhost:8000';

/** A test clock: starts at the real time and only moves when told to. */
export class TestClock {
  private ms = Date.now();
  now = () => new Date(this.ms);
  advance(ms: number) {
    this.ms += ms;
  }
  /** ISO timestamp `days` from now (negative = past). */
  inDays(days: number) {
    return new Date(this.ms + days * DAY_MS).toISOString();
  }
}

export const POLYGON: Polygon = {
  type: 'Polygon',
  coordinates: [
    [
      [-90, 40],
      [-90, 40.01],
      [-89.99, 40.01],
      [-90, 40],
    ],
  ],
};

/** A square property line from (west, south), `side` degrees across (clear of POLYGON). */
export const box = (west: number, south: number, side = 0.01): Polygon =>
  propertyLinePolygon([
    [west, south],
    [west + side, south],
    [west + side, south + side],
    [west, south + side],
  ]);

export const keyOf = (hexByte: string) => Uint8Array.from(Buffer.from(hexByte.repeat(32), 'hex'));

/** Asserts a club-data call fails with this error code. */
export async function expectCode(promise: Promise<unknown>, code: ClubApiError) {
  await expect(promise).rejects.toMatchObject({ name: 'ClubDataError', code });
}

/** How a write was refused (its code and words), or undefined when it was not. */
export const refusal = (promise: Promise<unknown>) =>
  promise.then(
    () => undefined,
    (e: { code: string; message: string }) => ({ code: e.code, message: e.message }),
  );

/** The pack bucket in memory, as S3 lists (by prefix) and deletes (a gone key is no error). */
export class MemoryPackFiles implements PackFileStore {
  readonly keys = new Set<string>();
  /** Every delete request, in order (a store with nothing to delete is never asked). */
  readonly deletes: string[][] = [];
  async list(prefix: string) {
    return [...this.keys].filter((key) => key.startsWith(prefix)).sort();
  }
  async delete(keys: readonly string[]) {
    this.deletes.push([...keys]);
    for (const key of keys) this.keys.delete(key);
  }
  /** The files the builder writes for a pack: its archive and its extracts beside it. */
  storePack(clubId: string, packId: string): string[] {
    const archive = mapPackKey(clubId, packId);
    const files = [archive, ...HOSTED_ARCHIVES.map((a) => hostedArchivePackKey(archive, a))];
    for (const key of files) this.keys.add(key);
    return files;
  }
}

export class World {
  readonly clock = new TestClock();
  readonly packFiles = new MemoryPackFiles();
  readonly raw: DynamoDBDocumentClient;
  readonly data: ClubData;
  /** The operator allow-list's subs (makeOperator adds one); empty: nobody is an operator. */
  readonly operatorSubs = new Set<string>();
  /** The internal-accounts list (subs, club ids, emails); empty: nobody is internal. */
  readonly internalAccounts = new Set<string>();
  /** The user pool as product events see it: each user's email (`<name>@example.test`). */
  readonly profiles = new Map<string, UserProfile | null>();
  private readonly users = new Map<string, string>();
  private readonly clubs = new Map<string, string>();
  private readonly properties = new Map<string, string>();

  private constructor(readonly tableName: string) {
    const client = new DynamoDBClient({
      endpoint: DYNAMODB_ENDPOINT,
      region: 'us-east-1',
      credentials: { accessKeyId: 'local', secretAccessKey: 'local' },
    });
    this.raw = DynamoDBDocumentClient.from(client, DOCUMENT_CLIENT_OPTIONS);
    this.data = createClubData({
      client: this.raw,
      tableName,
      now: this.clock.now,
      packFiles: this.packFiles,
      operators: () => Promise.resolve(this.operatorSubs),
      events: {
        userKey: () => Promise.resolve(EVENT_USER_KEY),
        internalAccounts: () => Promise.resolve(this.internalAccounts),
        userProfile: (userId) => Promise.resolve(this.profiles.get(userId) ?? null),
        // A test fails on a recording error rather than passing without the event.
        onError: (error) => {
          throw error;
        },
      },
    });
  }

  /** The user's sign-in is deleted from the user pool (Cognito AdminDeleteUser). */
  deleteSignIn(name: string) {
    this.profiles.set(this.user(name), null);
  }

  /** Signs the user up with this email (before their first request). */
  signUp(name: string, email: string) {
    this.profiles.set(this.user(name), { email, createdAt: this.clock.now().toISOString() });
  }

  /** The user's userHash, as product events key them. */
  userHash(name: string): string {
    return createHmac('sha256', EVENT_USER_KEY).update(this.user(name)).digest('hex');
  }

  /** Every product-event item of the user (their events and their marker), from the index. */
  eventItemsOf(name: string) {
    return this.query(GSI1, ATTR.GPK, gsi1Keys.eventUserPartition(this.userHash(name)));
  }

  /** The product events of one UTC day (YYYY-MM-DD; default: the clock's). */
  eventsOn(day = this.clock.now().toISOString().slice(0, 10)) {
    return this.query(undefined, ATTR.PK, `EVENTS#${day}`);
  }

  private async query(index: string | undefined, attribute: string, value: string) {
    const out = await this.raw.send(
      new QueryCommand({
        TableName: this.tableName,
        ...(index ? { IndexName: index } : {}),
        KeyConditionExpression: '#pk = :pk',
        ExpressionAttributeNames: { '#pk': attribute },
        ExpressionAttributeValues: { ':pk': value },
      }),
    );
    return out.Items ?? [];
  }

  /** The club's billing item as stored, below the admin's view (a pilot club's mark included). */
  async billingItem(clubId: string) {
    const out = await this.raw.send(
      new GetCommand({ TableName: this.tableName, Key: keys.subscription(clubId) }),
    );
    return out.Item;
  }

  /** Puts the test user on the operator allow-list. */
  makeOperator(name: string): Actor {
    this.operatorSubs.add(this.user(name));
    return this.as(name);
  }

  /** The public site's form store on this world's table and clock (the site-forms Lambda's). */
  siteForms(newId?: () => string): SiteFormStore {
    return createSiteFormStore({
      client: this.raw,
      tableName: this.tableName,
      now: this.clock.now,
      ...(newId ? { newId } : {}),
    });
  }

  /** The site's visit-count store on this world's table and clock (the site-forms Lambda's). */
  pageViews(): PageViewStore {
    return createPageViewStore({
      client: this.raw,
      tableName: this.tableName,
      now: this.clock.now,
    });
  }

  /** A new empty table with the placeholder plans seeded. */
  static async create(): Promise<World> {
    const world = new World(`club-data-test-${randomUUID()}`);
    await world.raw.send(new CreateTableCommand(createTableInput(world.tableName)));
    await world.data.seedPlans(SERVICE);
    return world;
  }

  /**
   * Writes club fields straight to the stored item, below the request schemas: a club stored
   * before a rule existed (e.g. a property line the shared rule would now refuse).
   */
  storeClubFields(clubId: string, fields: Record<string, unknown>) {
    return this.storeFields(keys.club(clubId), fields);
  }

  /** The same for a property (e.g. a line stored before the map-pack limit). */
  storePropertyFields(clubId: string, propertyId: string, fields: Record<string, unknown>) {
    return this.storeFields(keys.inClub(clubId, 'property', propertyId), fields);
  }

  /** The same for a zone (e.g. an area from before zones: no `propertyId`, or overlapping). */
  storeZoneFields(clubId: string, zoneId: string, fields: Record<string, unknown>) {
    return this.storeFields(keys.inClub(clubId, 'zone', zoneId), fields);
  }

  private async storeFields(key: Record<string, string>, fields: Record<string, unknown>) {
    const set = setFields(fields, this.clock.now().toISOString());
    await this.raw.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: key,
        UpdateExpression: set.expression,
        ExpressionAttributeNames: set.names,
        ExpressionAttributeValues: set.values,
      }),
    );
  }

  /** The same for a member (e.g. what their app reported before their guest pass ran out). */
  storeMemberFields(clubId: string, userId: string, fields: Record<string, unknown>) {
    return this.storeFields(keys.inClub(clubId, 'member', userId), fields);
  }

  /**
   * Runs `before` ahead of each of the next `times` commands of this class that club-data sends,
   * then sends the command: a concurrent write landing at just that moment.
   */
  interceptBefore(
    command: abstract new (...args: never[]) => object,
    before: () => Promise<unknown>,
    times = 1,
  ): void {
    const client = this.raw as unknown as { send: (...args: unknown[]) => Promise<unknown> };
    const send = client.send.bind(client);
    let left = times;
    client.send = async (...args: unknown[]) => {
      if (args[0] instanceof command && left > 0) {
        left -= 1;
        await before();
      }
      return send(...args);
    };
  }

  async destroy() {
    await this.raw.send(new DeleteTableCommand({ TableName: this.tableName }));
    this.raw.destroy();
  }

  /** The user id for a test username (created on first use). */
  user(name: string): string {
    let id = this.users.get(name);
    if (!id) {
      id = randomUUID();
      this.users.set(name, id);
      this.profiles.set(id, {
        email: `${name}@example.test`,
        createdAt: this.clock.now().toISOString(),
      });
    }
    return id;
  }

  as(name: string): Actor {
    return userActor(this.user(name));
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

/** Display name = username; initials = first two letters, upper-cased. */
export function profile(name: string) {
  return { displayName: name, initials: name.slice(0, 2).toUpperCase() };
}
