/**
 * An app message speaks for the node that sent the packet: its `sender` must be the packet's
 * `from` (stock firmware sets `from` on everything a phone sends, so a member can't forge it).
 * Every app message is sent by the hunter it is about or the phone that saw it (an OverdueAlert
 * or a HelpReply names the other hunter in `subject`), so a CheckOut or HelpEnded naming someone
 * else is a spoof: never delivered, never de-duplicated against the real one.
 */
import { AppMessageType, HUNTCLUB_PORT, encodeAppMessage, type AppMessage } from '../codec/appPort';
import { CheckInMode } from '../domain';
import { NODES, collect, connectedClient, tick } from '../testing/fixtures';

const { alice: ALICE, bob: BOB, carol: CAROL } = NODES;

const spoofable: AppMessage[] = [
  { type: AppMessageType.CheckOut, id: 11, sender: CAROL, checkInId: 5 },
  { type: AppMessageType.HelpEnded, id: 12, sender: CAROL, ackedId: 40 },
  { type: AppMessageType.CheckIn, id: 13, sender: CAROL, mode: CheckInMode.Moving },
];

async function listening() {
  jest.useFakeTimers();
  const { radio, client } = await connectedClient();
  return {
    radio,
    heard: collect(client, 'appMessage'),
    repeats: collect(client, 'appMessageRepeat'),
  };
}

afterEach(() => jest.useRealTimers());

describe('app message sender', () => {
  it.each(spoofable.map((m) => [AppMessageType[m.type], m] as const))(
    'ignores a %s that names another node as its sender',
    async (_name, message) => {
      const { radio, heard, repeats } = await listening();
      radio.injectData(BOB, HUNTCLUB_PORT, encodeAppMessage(message));
      await tick();
      expect(heard).toEqual([]);
      expect(repeats).toEqual([]);

      // The spoof did not take the real message's place in de-duplication.
      radio.injectData(CAROL, HUNTCLUB_PORT, encodeAppMessage(message));
      await tick();
      expect(heard.map((e) => [e.from, e.message])).toEqual([[CAROL, message]]);
    },
  );

  it("delivers a message about another hunter sent under the sender's own node", async () => {
    const { radio, heard } = await listening();
    const alert: AppMessage = {
      type: AppMessageType.OverdueAlert,
      id: 21,
      sender: BOB,
      subject: CAROL,
      checkInId: 5,
    };
    radio.injectData(BOB, HUNTCLUB_PORT, encodeAppMessage(alert));
    await tick();
    expect(heard.map((e) => e.message)).toEqual([alert]);
  });

  it("reads a packet with no `from` as our own radio's", async () => {
    const { radio, heard } = await listening();
    const own: AppMessage = { type: AppMessageType.CheckOut, id: 31, sender: ALICE };
    radio.injectData(0, HUNTCLUB_PORT, encodeAppMessage(own));
    radio.injectData(0, HUNTCLUB_PORT, encodeAppMessage({ ...own, id: 32, sender: BOB }));
    await tick();
    expect(heard.map((e) => e.message)).toEqual([own]);
  });
});
