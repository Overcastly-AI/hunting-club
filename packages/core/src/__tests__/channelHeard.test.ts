// Who a group message should reach ("Delivered to N of M"): radios heard on that channel lately,
// never the whole node DB. Three phones over FakeAir.
import { tick } from '@huntclub/mesh/testing';

import { ChannelHeard } from '../channelHeard';
import { CORE_CONFIG, MINUTE_MS } from '../config';
import { T0, party } from '../testing/party';

beforeEach(() => jest.useFakeTimers({ now: T0 }));
afterEach(() => jest.useRealTimers());

async function heardBy() {
  const { phones } = await party({ size: 3 });
  for (const p of phones) p.receipts.stop();
  const [me, bob, carol] = phones;
  const heard = new ChannelHeard(me!.ctx);
  return { me: me!, bob: bob!, carol: carol!, heard };
}

it('counts the other radios heard on a channel, never our own or another channel', async () => {
  const { me, bob, carol, heard } = await heardBy();
  expect(heard.count(0)).toBe(0);
  bob.client.sendText('Coming down');
  carol.client.sendText('On my way');
  me.client.sendText('Copy');
  await tick(1000);
  expect(heard.count(0)).toBe(2);
  expect(heard.count(1)).toBe(0);
  // Heard again: still two radios.
  bob.client.sendText('At the truck');
  await tick(1000);
  expect(heard.count(0)).toBe(2);
  heard.dispose();
});

it('drops a radio not heard within the window', async () => {
  const { bob, carol, heard } = await heardBy();
  bob.client.sendText('Coming down');
  await tick(1000);
  await tick(CORE_CONFIG.delivery.groupHeardMs - 10 * MINUTE_MS);
  carol.client.sendText('On my way');
  await tick(1000);
  expect(heard.count(0)).toBe(2);
  await tick(20 * MINUTE_MS);
  expect(heard.count(0)).toBe(1);
  heard.dispose();
});

it('stops counting once disposed', async () => {
  const { bob, heard } = await heardBy();
  heard.dispose();
  bob.client.sendText('Coming down');
  await tick(1000);
  expect(heard.count(0)).toBe(0);
});
