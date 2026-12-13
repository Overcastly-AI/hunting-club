/**
 * A party member's phone can put any `sender` in an app message, but stock firmware sends it
 * from its own node: a CheckOut or HelpEnded in someone else's name never takes them off the
 * board or ends their Ask for a Hand.
 */
import { AppMessageType, CheckInMode } from '@huntclub/mesh';
import { tick } from '@huntclub/mesh/testing';
import { HelpRequester } from '../help';
import { HelpInbox } from '../helpInbox';
import { HOME, T0, party } from '../testing/party';

beforeEach(() => jest.useFakeTimers({ now: T0 }));
afterEach(() => jest.useRealTimers());

describe("a message in another hunter's name", () => {
  it('a CheckOut for someone else leaves them checked in', async () => {
    const { phones } = await party();
    const [alice, bob, carol] = phones;
    alice!.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
    await tick(1000);
    const aliceNode = alice!.client.myNodeNum;
    const checkInId = alice!.checkIns.current!.messageId;

    bob!.client.sendAppMessage({
      type: AppMessageType.CheckOut,
      id: 0x5badf00d,
      sender: aliceNode,
      checkInId,
    });
    await tick(5_000);
    expect(carol!.board.get(aliceNode)).toMatchObject({ mode: CheckInMode.Spot, checkInId });
  });

  it('a HelpEnded for someone else leaves their Ask for a Hand open', async () => {
    const { phones } = await party();
    const [alice, bob, carol] = phones;
    const inbox = new HelpInbox(carol!.ctx, carol!.board);
    const request = new HelpRequester(alice!.ctx, { getLocation: () => HOME }).ask();
    await tick(10_000);
    const aliceNode = alice!.client.myNodeNum;
    expect(inbox.all).toEqual([expect.objectContaining({ sender: aliceNode, id: request.id })]);

    bob!.client.sendAppMessage({
      type: AppMessageType.HelpEnded,
      id: 0x5badf00d,
      sender: aliceNode,
      ackedId: request.id,
    });
    await tick(5_000);
    expect(inbox.all).toEqual([expect.objectContaining({ sender: aliceNode, id: request.id })]);
    expect(inbox.all[0]).not.toHaveProperty('endedAt');
  });
});
