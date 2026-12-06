// The club's stand list version over the mesh (SPEC StandListVersion): the admin's phone says the
// list changed; another phone hears it once, only when newer than its own copy, only on the club
// channel. Phones over FakeAir.
import { AppMessageType, decodeAppMessage, encodeAppMessage } from '@huntclub/mesh';
import { tick } from '@huntclub/mesh/testing';

import { unixSeconds } from '../context';
import { MINUTE_MS } from '../config';
import { StandListWatch, standListVersionMessage, type StandListEvents } from '../standList';
import { T0, onAir, party } from '../testing/party';

beforeEach(() => jest.useFakeTimers({ now: T0 }));
afterEach(() => jest.useRealTimers());

const CLUB_CHANNEL = 0;

/** The admin's phone and a member's, each with a watch on `channel`, and what the member heard. */
async function clubPhones(memberChannel = CLUB_CHANNEL) {
  const { phones, air } = await party({ size: 2 });
  for (const p of phones) p.receipts.stop();
  const [admin, member] = phones;
  const adminWatch = new StandListWatch(admin!.ctx, CLUB_CHANNEL);
  const memberWatch = new StandListWatch(member!.ctx, memberChannel);
  const heard: StandListEvents['newer'][] = [];
  const adminHeard: StandListEvents['newer'][] = [];
  memberWatch.on('newer', (e) => heard.push(e));
  adminWatch.on('newer', (e) => adminHeard.push(e));
  return { air, admin: admin!, member: member!, adminWatch, memberWatch, heard, adminHeard };
}

it('round-trips the version (unix seconds of the change) through the codec', () => {
  const message = standListVersionMessage(T0 + 999, { id: 7, sender: 0x1234, time: 1 });
  expect(message).toEqual({
    type: AppMessageType.StandListVersion,
    id: 7,
    sender: 0x1234,
    time: 1,
    version: unixSeconds(T0),
  });
  expect(decodeAppMessage(encodeAppMessage(message))).toEqual(message);
});

it('says a change on the club channel; another phone hears it once, never its sender', async () => {
  const { air, admin, adminWatch, heard, adminHeard } = await clubPhones();
  adminWatch.announce(T0);
  await tick(1000);
  expect(onAir(air, AppMessageType.StandListVersion)).toEqual([
    expect.objectContaining({ sender: admin.client.myNodeNum, version: unixSeconds(T0) }),
  ]);
  expect(heard).toEqual([{ version: unixSeconds(T0), sender: admin.client.myNodeNum }]);
  expect(adminHeard).toEqual([]);

  // The same change said again (another radio link): not news.
  adminWatch.announce(T0);
  await tick(1000);
  expect(heard).toHaveLength(1);

  // A later change is.
  adminWatch.announce(T0 + MINUTE_MS);
  await tick(1000);
  expect(heard.map((e) => e.version)).toEqual([unixSeconds(T0), unixSeconds(T0 + MINUTE_MS)]);
});

it('ignores a change older than its own last sync', async () => {
  const { adminWatch, memberWatch, heard } = await clubPhones();
  memberWatch.setSyncedAt(T0 + MINUTE_MS);
  adminWatch.announce(T0);
  await tick(1000);
  expect(heard).toEqual([]);
  // A sync never makes its copy older.
  memberWatch.setSyncedAt(T0 - MINUTE_MS);
  adminWatch.announce(T0 + 30_000);
  await tick(1000);
  expect(heard).toEqual([]);
});

it('ignores a version heard on another channel than the club’s', async () => {
  const { adminWatch, heard } = await clubPhones(1);
  adminWatch.announce(T0);
  await tick(1000);
  expect(heard).toEqual([]);
});

it('hears nothing once disposed', async () => {
  const { adminWatch, memberWatch, heard } = await clubPhones();
  memberWatch.dispose();
  adminWatch.announce(T0);
  await tick(1000);
  expect(heard).toEqual([]);
});
