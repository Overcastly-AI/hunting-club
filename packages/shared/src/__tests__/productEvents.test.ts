// Product events (product order items 1, 2, 5 and 9): each event's allow-list, and the internal
// accounts' email tags. Fails the build when an event could carry a field outside its allow-list.
import {
  INTERNAL_EMAIL_TAGS,
  isInternalEmail,
  PRODUCT_EVENT_COMMON_FIELDS,
  PRODUCT_EVENT_NAMES,
  PRODUCT_EVENT_SCHEMAS,
  type ProductEventName,
  productEventFields,
  SERVICE_EVENT_NAMES,
} from '../productEvents';

/** Each event's own fields beyond the common ones: the allow-list, written out on purpose. */
const EXTRAS: Record<ProductEventName, readonly string[]> = {
  account_created: [],
  club_created: [],
  property_saved: [],
  stand_created: [],
  invite_created: ['role'],
  member_joined: ['via', 'role'],
  member_removed: ['by'],
  map_pack_built: ['sizeBytes'],
  club_active_day: [],
  checkout_started: ['source', 'interval'],
  trial_started: ['interval'],
  subscription_activated: ['interval'],
  subscription_renewed: ['interval'],
  payment_failed: ['interval', 'attempt'],
  subscription_canceled: ['interval', 'reason'],
  comp_granted: ['until'],
  comp_ended: ['until'],
};

/** The service's (Stripe's billing) events: no account acted, so no userHash. */
const SERVICE: readonly ProductEventName[] = [
  'trial_started',
  'subscription_activated',
  'subscription_renewed',
  'payment_failed',
  'subscription_canceled',
  'comp_granted',
  'comp_ended',
];

/** Personal data no event may ever name: an email, a name, a position, a key or a token. */
const PERSONAL = /email|name|^lat|^lon|lng|coord|position|key|token|secret|^ip$|userId/i;

const CLUB = '00000000-0000-4000-8000-000000000001';
const HASH = 'a'.repeat(64);
const common = {
  ts: '2026-12-12T10:00:00.000Z',
  userHash: HASH,
  internal: false,
};

describe('product event allow-lists', () => {
  it('lists every event, each with exactly the common fields and its own extras', () => {
    expect([...PRODUCT_EVENT_NAMES].sort()).toEqual(Object.keys(EXTRAS).sort());
    expect([...SERVICE_EVENT_NAMES].sort()).toEqual([...SERVICE].sort());
    for (const event of PRODUCT_EVENT_NAMES) {
      const common = PRODUCT_EVENT_COMMON_FIELDS.filter(
        (f) =>
          (f !== 'clubId' || event !== 'account_created') &&
          (f !== 'userHash' || !SERVICE.includes(event)),
      );
      expect(productEventFields(event).sort()).toEqual([...common, ...EXTRAS[event]].sort());
    }
  });

  it('never names an email, a name, a position, a key or a token', () => {
    for (const event of PRODUCT_EVENT_NAMES) {
      for (const field of productEventFields(event)) {
        // userHash is the keyed hash, the only identifier an event carries.
        if (field === 'userHash') continue;
        expect(`${event}.${field}`).not.toMatch(PERSONAL);
      }
    }
  });
});

describe('product event schemas', () => {
  it.each(['email', 'name', 'lat', 'lon', 'userId', 'displayName'])(
    'refuses %s on every event',
    (field) => {
      for (const event of PRODUCT_EVENT_NAMES) {
        const record = { ...common, event, clubId: CLUB, [field]: 'x' };
        expect(PRODUCT_EVENT_SCHEMAS[event].safeParse(record).success).toBe(false);
      }
    },
  );

  it('takes a well-formed event, livemode optional', () => {
    const joined = {
      ...common,
      event: 'member_joined',
      clubId: CLUB,
      via: 'invite',
      role: 'guest',
    };
    expect(PRODUCT_EVENT_SCHEMAS.member_joined.parse(joined)).toEqual(joined);
    const active = { ...common, event: 'club_active_day', clubId: CLUB, livemode: false };
    expect(PRODUCT_EVENT_SCHEMAS.club_active_day.parse(active)).toEqual(active);
    expect(
      PRODUCT_EVENT_SCHEMAS.account_created.safeParse({ ...common, event: 'account_created' })
        .success,
    ).toBe(true);
  });

  it('refuses a raw id in place of the hash, and an account event with a club', () => {
    const raw = { ...common, userHash: '64d824c8-a0d1-70a9-fdfc-1f8138e91b49' };
    expect(
      PRODUCT_EVENT_SCHEMAS.club_created.safeParse({ ...raw, event: 'club_created', clubId: CLUB })
        .success,
    ).toBe(false);
    expect(
      PRODUCT_EVENT_SCHEMAS.account_created.safeParse({
        ...common,
        event: 'account_created',
        clubId: CLUB,
      }).success,
    ).toBe(false);
  });
});

describe('billing events (product order items 3 and 4)', () => {
  const billing = { ts: common.ts, internal: true, livemode: false, clubId: CLUB };

  it('takes each service event without a userHash, and refuses one with it', () => {
    const events = [
      { ...billing, event: 'trial_started', interval: 'year' },
      { ...billing, event: 'subscription_activated', interval: 'month' },
      { ...billing, event: 'subscription_renewed' },
      { ...billing, event: 'payment_failed', interval: 'year', attempt: 2 },
      { ...billing, event: 'subscription_canceled', reason: 'payment_failed' },
    ];
    for (const record of events) {
      const schema = PRODUCT_EVENT_SCHEMAS[record.event as ProductEventName];
      expect(schema.parse(record)).toEqual(record);
      expect(schema.safeParse({ ...record, userHash: HASH }).success).toBe(false);
    }
  });

  it("refuses a cancel reason Stripe never gives, and a failed try that isn't a count", () => {
    const canceled = { ...billing, event: 'subscription_canceled', reason: 'unhappy' };
    expect(PRODUCT_EVENT_SCHEMAS.subscription_canceled.safeParse(canceled).success).toBe(false);
    const failed = { ...billing, event: 'payment_failed', attempt: -1 };
    expect(PRODUCT_EVENT_SCHEMAS.payment_failed.safeParse(failed).success).toBe(false);
  });

  it('checkout_started: the admin’s, with a well-formed source only', () => {
    const started = {
      ...common,
      clubId: CLUB,
      event: 'checkout_started',
      source: 'pricing_cta',
      interval: 'year',
      livemode: false,
    };
    expect(PRODUCT_EVENT_SCHEMAS.checkout_started.parse(started)).toEqual(started);
    for (const source of ['', 'Pricing', 'a'.repeat(41), 'cta?x=1']) {
      expect(PRODUCT_EVENT_SCHEMAS.checkout_started.safeParse({ ...started, source }).success).toBe(
        false,
      );
    }
  });
});

describe('isInternalEmail', () => {
  const none = new Set<string>();

  it.each(['hunter+uitest@gmail.com', 'Hunter+UITest2@Gmail.com', 'a+huntclubuat@example.com'])(
    'knows the test tag in %s',
    (email) => expect(isInternalEmail(email, none)).toBe(true),
  );

  it.each(['hunter@gmail.com', 'hunter.uitest@gmail.com', 'uitest@example.com', 'a+deer@x.com'])(
    'counts %s as a real account',
    (email) => expect(isInternalEmail(email, none)).toBe(false),
  );

  it('knows a listed address, in any case', () => {
    expect(isInternalEmail('Owner@Example.com', new Set(['owner@example.COM']))).toBe(true);
  });

  it('keeps the tags free of any address', () => {
    for (const tag of INTERNAL_EMAIL_TAGS) expect(tag).not.toContain('@');
  });
});
