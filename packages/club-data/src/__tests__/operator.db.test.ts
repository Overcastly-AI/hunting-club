// The operator's read-only views end to end on DynamoDB Local: who is an operator, and the site's
// contact messages (as the site-forms Lambda stores them) newest first, a page at a time, for
// operators only. Club admins are not operators.
import { OPERATOR_PAGING } from '@huntclub/shared';
import { ANONYMOUS, SERVICE } from '../index';
import { World, expectCode } from '../testing/world';

let w: World;

beforeEach(async () => {
  w = await World.create();
  await w.createClub('Oak Ridge', 'alice');
});
afterEach(() => w.destroy());

/** `count` contact messages, one a minute apart, numbered from 1 (the oldest). */
async function sendMessages(count: number) {
  const store = w.siteForms();
  for (let n = 1; n <= count; n++) {
    await store.addContactMessage({
      name: `Sender ${n}`,
      email: `sender${n}@example.com`,
      message: `Message ${n}`,
    });
    w.clock.advance(60_000);
  }
}

describe('getOperatorStatus', () => {
  it('says whether the caller is on the allow-list', async () => {
    const owner = w.makeOperator('owner');
    expect(await w.data.getOperatorStatus(owner)).toEqual({ operator: true });
    // A club admin is not an operator.
    expect(await w.data.getOperatorStatus(w.as('alice'))).toEqual({ operator: false });
  });

  it('refuses anonymous callers', async () => {
    await expectCode(w.data.getOperatorStatus(ANONYMOUS), 'not_authenticated');
  });
});

describe('listContactMessages', () => {
  it('lists the messages newest first, with their ids and dates', async () => {
    const owner = w.makeOperator('owner');
    await sendMessages(2);
    const page = await w.data.listContactMessages(owner);
    expect(page.next).toBeUndefined();
    expect(page.messages.map((m) => m.name)).toEqual(['Sender 2', 'Sender 1']);
    expect(page.messages[0]).toMatchObject({
      email: 'sender2@example.com',
      message: 'Message 2',
    });
    expect(page.messages[0]!.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(Date.parse(page.messages[0]!.createdAt)).toBeGreaterThan(
      Date.parse(page.messages[1]!.createdAt),
    );
  });

  it('pages through every message with the cursor, never repeating one', async () => {
    const owner = w.makeOperator('owner');
    const total = OPERATOR_PAGING.pageSize + 3;
    await sendMessages(total);
    const first = await w.data.listContactMessages(owner);
    expect(first.messages).toHaveLength(OPERATOR_PAGING.pageSize);
    expect(first.messages[0]!.name).toBe(`Sender ${total}`);
    const second = await w.data.listContactMessages(owner, first.next);
    expect(second.messages.map((m) => m.name)).toEqual(['Sender 3', 'Sender 2', 'Sender 1']);
    expect(second.next).toBeUndefined();
  });

  it('lists none of the beta list, only contact messages', async () => {
    const owner = w.makeOperator('owner');
    await w.siteForms().addWaitlistSignup({ email: 'jo@example.com', consent: true });
    expect((await w.data.listContactMessages(owner)).messages).toEqual([]);
  });

  it('refuses a cursor it did not give', async () => {
    const owner = w.makeOperator('owner');
    const foreign = Buffer.from(
      JSON.stringify({ PK: 'CLUB#x', SK: 'CLUB', GSI1PK: 'PLANS', GSI1SK: 'x' }),
    ).toString('base64url');
    await expectCode(w.data.listContactMessages(owner, foreign), 'invalid');
    await expectCode(w.data.listContactMessages(owner, 'not base64!'), 'invalid');
    await expectCode(w.data.listContactMessages(owner, 'e30'), 'invalid'); // {}
  });
});

describe('listContactMessages', () => {
  it('is for operators only: club admins are forbidden, anonymous callers unauthenticated', async () => {
    await sendMessages(1);
    await expectCode(w.data.listContactMessages(w.as('alice')), 'forbidden');
    await expectCode(w.data.listContactMessages(ANONYMOUS), 'not_authenticated');
    // The service passes every rule, as it does for clubs.
    expect((await w.data.listContactMessages(SERVICE)).messages).toHaveLength(1);
  });

  it('turns everyone away when the allow-list is empty', async () => {
    await sendMessages(1);
    await expectCode(w.data.listContactMessages(w.as('owner')), 'forbidden');
  });
});
