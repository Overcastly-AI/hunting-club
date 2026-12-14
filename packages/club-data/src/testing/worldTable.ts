/**
 * A DynamoDB Local test table and the club data layer on it, for World (world.ts) to build clubs
 * in: its clock, its users, the stores the Lambdas share, and raw reads and writes below the
 * schemas.
 */
import { randomUUID } from 'node:crypto';
import { DeleteTableCommand, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { createHmac } from 'node:crypto';
import {
  DynamoDBDocumentClient,
  GetCommand,
  QueryCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { type Actor, userActor } from '../actor';
import { createClubData, type ClubData } from '../index';
import { DOCUMENT_CLIENT_OPTIONS, setFields } from '../db';
import { ATTR, GSI1, gsi1Keys, keys } from '../items';
import type { UserProfile } from '../productEvents';
import { createPageViewStore, type PageViewStore } from '../siteAnalytics';
import { createSiteFormStore, type SiteFormStore } from '../siteForms';
import { DYNAMODB_ENDPOINT, EVENT_USER_KEY, MemoryPackFiles, TestClock } from './fixtures';

export class WorldTable {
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

  protected constructor(readonly tableName: string) {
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
}
