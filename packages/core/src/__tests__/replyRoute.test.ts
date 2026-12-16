// Answers go back the way their message came (replyRoute.ts): a Receipt and our answer to an Ask
// for a Hand on the channel the message arrived on, or to its sender alone for a direct message.
// Before, both always went out on channel 0, which a party member outside the club never hears.

import {
  AppMessageType,
  HelpAnswer,
  generatePartyChannelSet,
  type AppMessage,
  type SendOptions,
} from '@huntclub/mesh';
import { seededRandom, tick } from '@huntclub/mesh/testing';
import { CORE_CONFIG } from '../config';
import { HelpInbox } from '../helpInbox';
import { CLUB_PARTY_CHANNEL } from '../partyTypes';
import { applyChannelSet } from '../radioChannels';
import { replyRouteOf } from '../replyRoute';
import { parseSafetySnapshot } from '../safetySnapshot';
import { fakeTimersFromT0 } from '../testing/clock';
import { T0, party, settle, type Phone } from '../testing/party';

fakeTimersFromT0();

const CLUB = generatePartyChannelSet({ random: seededRandom(0xc1ab), name: 'Club' });
const PARTY = generatePartyChannelSet({ random: seededRandom(0x9a27) });

/** Alice and Bob in a club party: the club's channel 0, the party's channel 1. */
async function inClubParty() {
  const { phones, air } = await party({ size: 2 });
  for (const p of phones) await settle(applyChannelSet(p.client, PARTY, { under: CLUB }));
  const [alice, bob] = phones as [Phone, Phone];
  // Every app message Alice sends, with its send options.
  const sends = jest.spyOn(alice.client, 'sendAppMessage');
  return { alice, bob, air, sends };
}

/** The options Alice sent her messages of `type` with. */
const sentWith = (
  sends: jest.SpyInstance<unknown, [AppMessage, SendOptions?]>,
  type: AppMessageType,
) => sends.mock.calls.filter(([message]) => message.type === type).map(([, opts]) => opts);

describe('replyRouteOf', () => {
  it('answers a broadcast on its channel, and a direct message to its sender alone', () => {
    const me = 0xa;
    expect(replyRouteOf({ from: 0xb, to: 0xffffffff, channel: 1 }, me)).toEqual({ channel: 1 });
    expect(replyRouteOf({ from: 0xb, to: me, channel: 0 }, me)).toEqual({ channel: 0, to: 0xb });
    // Our node number not known yet: never mistaken for a direct message.
    expect(replyRouteOf({ from: 0xb, to: 0, channel: 2 }, 0)).toEqual({ channel: 2 });
  });
});

describe('receipts', () => {
  it('go back on the channel the message came on', async () => {
    const { alice, bob, sends } = await inClubParty();
    bob.client.sendText('On the ridge', { channel: CLUB_PARTY_CHANNEL });
    await tick(CORE_CONFIG.receipts.jitterMs + 1_000);
    expect(sentWith(sends, AppMessageType.Receipt)).toEqual([
      expect.objectContaining({ channel: CLUB_PARTY_CHANNEL, wantAck: false }),
    ]);
    expect(sentWith(sends, AppMessageType.Receipt)[0]).not.toHaveProperty('to');
    expect(alice.receipts.sent).toBe(1);
  });

  it('go to the sender alone for a direct message', async () => {
    const { alice, bob, sends } = await inClubParty();
    bob.client.sendText('Where are you?', { to: alice.client.myNodeNum });
    await tick(CORE_CONFIG.receipts.jitterMs + 1_000);
    expect(sentWith(sends, AppMessageType.Receipt)).toEqual([
      expect.objectContaining({ to: bob.client.myNodeNum, channel: 0 }),
    ]);
  });
});

describe('our answer to an Ask for a Hand', () => {
  const ask = (bob: Phone, opts: SendOptions) =>
    bob.client.sendAppMessage(
      { type: AppMessageType.HelpRequest, id: 41, sender: bob.client.myNodeNum },
      opts,
    );

  it('goes to the group on the channel the request came on', async () => {
    const { alice, bob, sends } = await inClubParty();
    const inbox = new HelpInbox(alice.ctx, alice.board);
    ask(bob, { channel: CLUB_PARTY_CHANNEL });
    await tick(5_000);
    inbox.answer(bob.client.myNodeNum, 41, HelpAnswer.Coming);
    expect(sentWith(sends, AppMessageType.HelpReply)).toEqual([
      expect.objectContaining({ channel: CLUB_PARTY_CHANNEL }),
    ]);
    expect(inbox.state.replying?.[0]?.route).toEqual({ channel: CLUB_PARTY_CHANNEL });
    inbox.dispose();
  });

  it('goes to the asker alone when the request came as a direct message', async () => {
    const { alice, bob, sends } = await inClubParty();
    const inbox = new HelpInbox(alice.ctx, alice.board);
    ask(bob, { to: alice.client.myNodeNum });
    await tick(5_000);
    inbox.answer(bob.client.myNodeNum, 41, HelpAnswer.Coming);
    expect(sentWith(sends, AppMessageType.HelpReply)).toEqual([
      expect.objectContaining({ to: bob.client.myNodeNum, channel: 0 }),
    ]);
    inbox.dispose();
  });
});

describe('a kept answer’s route (the safety snapshot)', () => {
  /** A request kept with `route`, read back. */
  const keptRoute = (route: unknown) =>
    parseSafetySnapshot({
      helpInbox: {
        group: 'party',
        open: [{ id: 1, sender: 7, heardAt: T0, replyRoute: route }],
        closed: [],
        replying: [
          {
            packetId: 2,
            attempts: 1,
            reply: {
              type: AppMessageType.HelpReply,
              id: 3,
              sender: 8,
              subject: 7,
              ackedId: 1,
              answer: HelpAnswer.Coming,
            },
            route,
          },
        ],
      },
    })!.helpInbox!;

  it('comes back as it was kept', () => {
    for (const route of [{ channel: 1 }, { channel: 0, to: 7 }]) {
      expect(keptRoute(route).open[0]!.replyRoute).toEqual(route);
      expect(keptRoute(route).replying![0]!.route).toEqual(route);
    }
  });

  it('reads a damaged one as none (channel 0, to everyone, as before)', () => {
    for (const route of [{ channel: 'one' }, { channel: 1, to: 'bob' }, 'party']) {
      expect(keptRoute(route).open[0]).not.toHaveProperty('replyRoute');
      expect(keptRoute(route).replying![0]).not.toHaveProperty('route');
    }
  });
});
