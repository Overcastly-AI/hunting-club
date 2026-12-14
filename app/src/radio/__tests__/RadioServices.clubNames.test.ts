// RadioServices in a club: club names and who is in which stand, on every mesh view.
import { fixedSun, onAir, party } from '@huntclub/core/testing';
import { AppMessageType, CheckInMode } from '@huntclub/mesh';
import { tick } from '@huntclub/mesh/testing';

import { buildBoard } from '../../board/boardModel';
import { connectChat } from '../../chat/chatReceive';
import { createChatStore, groupConversation } from '../../chat/model';
import { openClubStands, withOccupancy } from '../../checkin/occupancy';
import { createMapDataStore } from '../../map/dataSource';
import { placeLabel } from '../../map/labels';
import { connectMapData, nodeDisplayName } from '../../map/meshMapData';
import { whoIs } from '../../safety/SafetyRadio';
import { radioServicesHooks, testClub, trackServices } from '../../test-utils/radioServices';
import { RadioServices } from '../RadioServices';
import { DEFAULT_SERVICES_OPTIONS } from '../radioServicesOptions';

radioServicesHooks();

const RIDGE = { lat: 40.01, lon: -90 };
// The club's channels are already on both radios (none to put on): the two phones hear each other.
const ours = testClub({
  channelSet: undefined,
  stands: [
    { meshId: 1, name: 'Creek Stand', position: { lat: 40, lon: -90 } },
    { meshId: 2, name: 'Ridge Ladder', position: RIDGE },
  ],
});

async function heardCheckIn() {
  const { phones, air } = await party({ size: 2, clubModes: true });
  const [me, other] = phones;
  const s = new RadioServices(me!.client, { ...DEFAULT_SERVICES_OPTIONS, club: ours });
  trackServices(s);
  for (const p of phones) p.receipts.stop();
  const chat = createChatStore();
  const stopChat = connectChat(s.chatRadio, chat);
  const dale = other!.client.myNodeNum;
  const daleName = nodeDisplayName(me!.client.nodes.get(dale), dale);
  other!.checkIns.checkIn({ mode: CheckInMode.Stand, standId: 2, pin: RIDGE });
  await tick(1000);
  stopChat();
  return { s, air, other: other!, dale, daleName, chat };
}

describe("club names and who is in which stand, on every mesh view (another member's check-in)", () => {
  it("names the stand on the map, the board, chat cards and safety alerts, not 'Club stand'", async () => {
    const { s, dale, daleName, chat } = await heardCheckIn();
    const map = createMapDataStore();
    const stop = connectMapData(s.mapRadio, map, s.names);
    expect(map.getSnapshot().hunters.map((h) => placeLabel(h.place))).toEqual(['Ridge Ladder']);
    stop();
    const { boardRadio: b } = s;
    const board = buildBoard(
      {
        myNodeNum: b.client.myNodeNum,
        nodes: b.client.nodes,
        checkIns: b.board.all,
        stands: b.stands,
        graceMinutes: b.graceMinutes,
        ...(b.names ? { names: b.names } : {}),
        sun: fixedSun(),
      },
      Date.now(),
    );
    expect(board.out.map((o) => o.place)).toEqual(['Ridge Ladder']);
    expect(whoIs(s.safetyRadio, dale).place).toEqual({ kind: 'stand', name: 'Ridge Ladder' });
    // The card is in the Whole club thread: it came on the club's channel.
    expect(chat.getSnapshot()).toEqual([
      expect.objectContaining({
        kind: 'system',
        conversation: groupConversation('club'),
        fromName: daleName,
        text: expect.stringContaining('Ridge Ladder'),
      }),
    ]);
  });

  it('marks the stand taken for Check In and the nearest stand, from the same rule as the map', async () => {
    const { s, daleName } = await heardCheckIn();
    const { club: view } = s.checkInRadio;
    const stands = withOccupancy(view!.stands, view!.board.all, view!.nameOf);
    expect(stands.map((st) => [st.name, st.occupiedBy])).toEqual([
      ['Creek Stand', undefined],
      ['Ridge Ladder', daleName],
    ]);
    expect(openClubStands(view!.stands, s.board.all).map((st) => st.name)).toEqual(['Creek Stand']);
  });
});

describe("club names and who is in which stand, on every mesh view (another member's check-in)", () => {
  it('follows a renamed stand at once, and never sends our check-in again for it', async () => {
    const { s, air, other, dale } = await heardCheckIn();
    s.checkIns.checkIn({ mode: CheckInMode.Stand, standId: 1 });
    const view = s.checkInRadio;
    const renamed = { ...ours, stands: ours.stands.map((st) => ({ ...st, name: `${st.name} 2` })) };
    expect(s.setClub({ club: renamed })).toBe(true);
    expect(whoIs(s.safetyRadio, dale).place).toEqual({ kind: 'stand', name: 'Ridge Ladder 2' });
    expect(s.names.stand?.(1)).toBe('Creek Stand 2');
    // Others checking in and out change who is in the stands, never the view or our check-in.
    expect(s.checkInRadio).not.toBe(view);
    const again = s.checkInRadio;
    other.checkIns.checkOut();
    await tick(1000);
    expect(s.board.get(dale)).toBeUndefined();
    expect(s.checkInRadio).toBe(again);
    const ourCheckIns = onAir(air, AppMessageType.CheckIn).filter(
      (m) => m.sender === s.client.myNodeNum,
    );
    expect(ourCheckIns).toHaveLength(1);
  });

  it('counts who should get a group message: radios heard on the channel, the party by its roster', async () => {
    const { s } = await heardCheckIn();
    // Only the other member was heard on the club's channel; no party, so nobody on its slot.
    expect(s.chatRadio.groupSize('club')).toBe(1);
    expect(s.chatRadio.groupSize('party')).toBe(0);
  });
});
