// Product events (product order items 1, 2 and 5) against DynamoDB Local: each emitter fires once
// per real action where it happens, a retried request adds nothing, internal test accounts are
// flagged, and Delete account leaves no event row linkable to the account.
import { randomUUID } from 'node:crypto';
import type { ProductEventName } from '@huntclub/shared/productEvents';
import { SERVICE } from '../actor';
import { expectCode, POLYGON, World } from '../testing/world';

let w: World;

beforeEach(async () => {
  w = await World.create();
});
afterEach(() => w.destroy());

/** The user's events of one kind (from the index: every item with their userHash). */
async function eventsOf(name: string, event: ProductEventName) {
  return (await w.eventItemsOf(name)).filter((item) => item.event === event);
}

const stand = (name: string, id?: string) => ({
  ...(id ? { id } : {}),
  name,
  type: 'tree_stand' as const,
  lat: 40.005,
  lon: -89.995,
});

describe('each event, once per real action', () => {
  it('club_created: the creating admin’s, with the club', async () => {
    const clubId = await w.createClub('Fresh', 'ada');
    const [created] = await eventsOf('ada', 'club_created');
    expect(created).toMatchObject({ clubId, userHash: w.userHash('ada'), internal: false });
    expect(await eventsOf('ada', 'club_created')).toHaveLength(1);
  });

  it('property_saved: the club’s first line only, a retried create not counted again', async () => {
    const clubId = await w.createClub('Fresh', 'ada');
    const ada = w.as('ada');
    const id = randomUUID();
    await w.data.createProperty(ada, clubId, { id, name: 'Home', boundary: POLYGON });
    // The same create sent again (a lost response), then a redrawn line.
    await w.data.createProperty(ada, clubId, { id, name: 'Home', boundary: POLYGON });
    await w.data.updateProperty(ada, clubId, id, { boundary: POLYGON });
    expect(await eventsOf('ada', 'property_saved')).toHaveLength(1);
  });

  it('property_saved: a club whose first line came from elsewhere counts its first redraw', async () => {
    const clubId = await w.createClub('Fresh', 'ada');
    const property = await w.createProperty('Fresh', 'Home');
    await w.data.updateProperty(w.as('ada'), clubId, property.id, { name: 'Home Farm' });
    expect(await eventsOf('ada', 'property_saved')).toHaveLength(0);
    await w.data.updateProperty(w.as('ada'), clubId, property.id, { boundary: POLYGON });
    expect(await eventsOf('ada', 'property_saved')).toHaveLength(1);
  });

  it('stand_created: the club’s first stand only', async () => {
    const clubId = await w.createClub('Fresh', 'ada');
    await w.createProperty('Fresh', 'Home');
    const id = randomUUID();
    await w.data.createStand(w.as('ada'), clubId, stand('Creek', id));
    await w.data.createStand(w.as('ada'), clubId, stand('Creek', id));
    await w.data.createStand(w.as('ada'), clubId, stand('Ridge'));
    expect(await eventsOf('ada', 'stand_created')).toHaveLength(1);
  });
});

describe('membership events, once per real action', () => {
  it('invite_created, member_joined via the invite, and a repeat scan not counted', async () => {
    const clubId = await w.createClub('Fresh', 'ada');
    const invite = await w.data.createInvite(w.as('ada'), clubId, {
      role: 'guest',
      expiresAt: w.clock.inDays(7),
      memberExpiresAt: w.clock.inDays(3),
    });
    expect(await eventsOf('ada', 'invite_created')).toEqual([
      expect.objectContaining({ clubId, role: 'guest' }),
    ]);
    const join = { displayName: 'max', initials: 'MA' };
    await w.data.redeemInvite(w.as('max'), invite.token, join);
    await w.data.redeemInvite(w.as('max'), invite.token, join);
    expect(await eventsOf('max', 'member_joined')).toEqual([
      expect.objectContaining({ clubId, via: 'invite', role: 'guest' }),
    ]);
  });

  it('member_removed: by an admin, or the member leaving', async () => {
    const clubId = await w.createClub('Fresh', 'ada');
    await w.addMember('Fresh', 'max');
    await w.addMember('Fresh', 'gus');
    await w.data.removeMember(w.as('ada'), clubId, w.user('max'));
    await w.data.removeMember(w.as('gus'), clubId, w.user('gus'));
    expect(await eventsOf('ada', 'member_removed')).toEqual([
      expect.objectContaining({ clubId, by: 'admin' }),
    ]);
    expect(await eventsOf('gus', 'member_removed')).toEqual([
      expect.objectContaining({ clubId, by: 'self' }),
    ]);
  });
});

describe('map pack events', () => {
  it('map_pack_built: the requesting admin’s, once the pack is ready', async () => {
    // A Stripe test-mode club: internal, livemode false (from its billing record).
    const clubId = await w.provisionClub('Fresh', 'ada');
    await w.data.applyStripeEvent(SERVICE, w.stripeSync(clubId, { livemode: false }));
    const property = await w.createProperty('Fresh', 'Home');
    const pack = await w.data.startMapPackBuild(w.as('ada'), clubId, {
      propertyId: property.id,
      bounds: [-90, 40, -89.99, 40.01],
      minZoom: 8,
      maxZoom: 15,
      source: 'usgs-topo',
    });
    const ready = { sizeBytes: 2048, builtAt: w.clock.inDays(0) };
    await w.data.finishMapPack(SERVICE, clubId, pack.id, { ready, requestedBy: w.user('ada') });
    expect(await eventsOf('ada', 'map_pack_built')).toEqual([
      expect.objectContaining({ clubId, sizeBytes: 2048, internal: true, livemode: false }),
    ]);
  });

  it('records nothing for the service’s own writes', async () => {
    await w.createClub('Fresh', 'ada');
    await w.createProperty('Fresh', 'Home');
    await w.createStand('Fresh', 'Creek');
    await w.createInvite('Fresh');
    await w.readyPack('Fresh', w.property('Home'));
    const events = (await w.eventsOn()).map((e) => e.event);
    expect(events).toEqual(['club_created']);
  });
});

describe('checkout_started (product order item 3)', () => {
  const started = {
    sessionId: 'cs_test_1',
    source: 'pricing_cta',
    interval: 'month',
    livemode: false,
  } as const;

  it('the admin’s, once per Checkout Session, with its source, interval and livemode', async () => {
    const clubId = await w.provisionClub('Fresh', 'ada');
    await w.data.recordCheckoutStarted(w.as('ada'), clubId, started);
    await w.data.recordCheckoutStarted(w.as('ada'), clubId, started);
    expect(await eventsOf('ada', 'checkout_started')).toEqual([
      expect.objectContaining({
        clubId,
        source: 'pricing_cta',
        interval: 'month',
        livemode: false,
        userHash: w.userHash('ada'),
      }),
    ]);
  });

  it('refuses anyone but the club’s admins', async () => {
    const clubId = await w.provisionClub('Fresh', 'ada');
    await w.addMember('Fresh', 'max');
    await expectCode(w.data.recordCheckoutStarted(w.as('max'), clubId, started), 'forbidden');
    expect(await eventsOf('max', 'checkout_started')).toEqual([]);
  });
});

describe('internal test accounts', () => {
  it('flags every event of a +uitest account internal, and a normal address real', async () => {
    w.signUp('tess', 'tess+uitest@gmail.com');
    w.signUp('ann', 'ann@gmail.com');
    for (const [name, club] of [
      ['tess', 'Test'],
      ['ann', 'Real'],
    ] as const) {
      await w.data.recordActivity(w.as(name));
      const clubId = await w.createClub(club, name);
      await w.data.recordActivity(w.as(name), clubId);
    }
    const flags = async (name: string) => (await w.eventItemsOf(name)).map((e) => e.internal);
    // Three events and the account's marker each.
    expect(await flags('tess')).toEqual([true, true, true, true]);
    expect(await flags('ann')).toEqual([false, false, false, false]);
  });

  it('flags a club on the internal-accounts list', async () => {
    const clubId = await w.createClub('Fresh', 'ada');
    w.internalAccounts.add(clubId);
    await w.data.recordActivity(w.as('ada'), clubId);
    expect(await eventsOf('ada', 'club_active_day')).toEqual([
      expect.objectContaining({ internal: true }),
    ]);
    expect(await eventsOf('ada', 'club_created')).toEqual([
      expect.objectContaining({ internal: false }),
    ]);
  });
});

describe('Delete account', () => {
  it('leaves no event row linkable to the account after the deletion step', async () => {
    const clubId = await w.createClub('Fresh', 'ada');
    await w.addMember('Fresh', 'max');
    await w.data.recordActivity(w.as('max'), clubId);
    await w.data.removeMember(w.as('max'), clubId, w.user('max'));
    await w.data.recordActivity(w.as('ada'), clubId);
    expect((await w.eventItemsOf('max')).length).toBeGreaterThan(0);

    await w.data.deleteAccount(w.as('max'), w.user('max'));
    w.deleteSignIn('max');
    await w.data.deleteAccountEvents(w.as('max'), w.user('max'));
    // A request with the deleted account's still-valid token records nothing again.
    await w.data.recordActivity(w.as('max'), clubId);

    expect(await w.eventItemsOf('max')).toEqual([]);
    const day = JSON.stringify(await w.eventsOn());
    expect(day).not.toContain(w.userHash('max'));
    expect(day).toContain(w.userHash('ada'));
  });
});
