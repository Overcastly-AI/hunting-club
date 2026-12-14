import { Portnums } from '../protobufs';
import { MeshClient } from '../MeshClient';
import { FakeRadio } from '../transports/FakeTransport';
import {
  collect,
  connectedClient as connected,
  connectedMesh,
  createClient as makeClient,
  swallowWrites,
  tick,
} from '../testing/fixtures';
import { SPECIAL_CONFIG_NONCES } from '../codec/radio';
import type { RandomSource } from '../random';

import { fakeTimers } from '../testing/timers';

import { ALICE, BOB, CAROL } from '../testing/meshClientFixtures';

fakeTimers();

describe('handshake', () => {
  it('sends want_config_id with a random nonce and becomes ready on the matching config_complete', async () => {
    const radio = new FakeRadio({
      nodeNum: ALICE,
      longName: 'Alice',
      firmwareVersion: '2.7.26.54e0d8d',
    });
    const client = makeClient(radio);
    const states = collect(client, 'state');
    const ready = collect(client, 'ready');
    await client.connect();
    await tick();

    expect(states).toEqual(['connecting', 'configuring', 'ready']);
    expect(ready).toEqual([{ myNodeNum: ALICE }]);
    const [nonce] = radio.configNonces();
    expect(nonce).toBeGreaterThan(0);
    expect(SPECIAL_CONFIG_NONCES).not.toContain(nonce);

    expect(client.myNodeNum).toBe(ALICE);
    expect(client.firmwareVersion).toBe('2.7.26.54e0d8d');
    expect(client.nodes.get(ALICE)?.user?.longName).toBe('Alice');
    expect(client.channels.size).toBe(8);
    expect(client.channels.get(0)?.settings?.name).toBe('Test');
    expect(client.config.lora?.region).toBeDefined();
    expect(client.config.device).toBeDefined();
    expect(client.config.position?.rxGpio).toBe(34);
    expect(client.moduleConfig.mqtt).toBeDefined();
  });

  it('loads other nodes from the config dump', async () => {
    const {
      clients: [client],
    } = await connectedMesh([{ nodeNum: ALICE }, { nodeNum: BOB, longName: 'Bob' }]);
    expect(client.nodes.get(BOB)?.user?.longName).toBe('Bob');
  });
});

describe('handshake', () => {
  it('re-runs the handshake with a fresh nonce after every reconnect', async () => {
    const { radio, client } = await connected({ nodeNum: ALICE });
    const states = collect(client, 'state');
    const ready = collect(client, 'ready');

    radio.dropLink();
    expect(client.state).toBe('disconnected');
    radio.restoreLink();
    await tick();
    radio.dropLink();
    radio.restoreLink();
    await tick();

    const nonces = radio.configNonces();
    expect(nonces).toHaveLength(3);
    expect(new Set(nonces).size).toBe(3);
    expect(radio.handshakes).toBe(3);
    expect(ready).toHaveLength(2);
    expect(states).toEqual([
      'disconnected',
      'connecting',
      'configuring',
      'ready',
      'disconnected',
      'connecting',
      'configuring',
      'ready',
    ]);
    expect(client.state).toBe('ready');
  });

  it('ignores a config_complete with a stale nonce', async () => {
    const radio = new FakeRadio({ nodeNum: ALICE });
    swallowWrites(radio);
    const client = makeClient(radio);
    await client.connect();
    await tick();
    radio.injectFromRadio({ payloadVariant: { case: 'configCompleteId', value: 12345 } });
    await tick();
    expect(client.state).toBe('configuring');
    radio.injectFromRadio({
      payloadVariant: { case: 'configCompleteId', value: radio.configNonces()[0]! },
    });
    await tick();
    expect(client.state).toBe('ready');
  });
});

describe('handshake', () => {
  it('retries want_config_id if the dump never completes', async () => {
    const radio = new FakeRadio({ nodeNum: ALICE });
    swallowWrites(radio);
    const client = makeClient(radio, { handshakeTimeoutMs: 1000 });
    await client.connect();
    await tick(999);
    expect(radio.configNonces()).toHaveLength(1);
    await tick(1);
    expect(radio.configNonces()).toHaveLength(2);
    await tick(1000);
    expect(radio.configNonces()).toHaveLength(3);
    radio.dropLink();
    await tick(5000);
    expect(radio.configNonces()).toHaveLength(3);
  });

  it('waits out a slow config dump that keeps coming instead of restarting it', async () => {
    const radio = new FakeRadio({ nodeNum: ALICE });
    swallowWrites(radio);
    const client = makeClient(radio, { handshakeTimeoutMs: 1000 });
    await client.connect();
    // A big node list over a slow link: one part every 600 ms, 3 s in all.
    for (let num = 1; num <= 5; num++) {
      await tick(600);
      radio.injectFromRadio({ payloadVariant: { case: 'nodeInfo', value: { num } } });
    }
    await tick(600);
    expect(radio.configNonces()).toHaveLength(1);
    radio.injectFromRadio({
      payloadVariant: { case: 'configCompleteId', value: radio.configNonces()[0]! },
    });
    await tick();
    expect(client.state).toBe('ready');
  });

  it('asks again when only live packets come, not the dump', async () => {
    const radio = new FakeRadio({ nodeNum: ALICE });
    swallowWrites(radio);
    const client = makeClient(radio, { handshakeTimeoutMs: 1000 });
    await client.connect();
    await tick(600);
    radio.injectText(BOB, 'hello');
    await tick(400);
    expect(radio.configNonces()).toHaveLength(2);
    expect(client.state).toBe('configuring');
  });
});

describe('handshake', () => {
  it('re-handshakes when the radio reports it rebooted', async () => {
    const { radio, client } = await connected({ nodeNum: ALICE });
    const rebooted = collect(client, 'rebooted');
    radio.injectFromRadio({ payloadVariant: { case: 'rebooted', value: true } });
    await tick();
    expect(rebooted).toHaveLength(1);
    expect(radio.configNonces()).toHaveLength(2);
    expect(client.state).toBe('ready');
  });

  it('never chooses a special nonce', async () => {
    // 69420 = 0x00010f2c, then 69421, then a normal value.
    const seq = [
      Uint8Array.of(0, 1, 0x0f, 0x2c),
      Uint8Array.of(0, 1, 0x0f, 0x2d),
      Uint8Array.of(0, 0, 0, 7),
    ];
    const random: RandomSource = (n) =>
      n === 4 && seq.length ? seq.shift()! : new Uint8Array(n).fill(1);
    const radio = new FakeRadio({ nodeNum: ALICE });
    const client = new MeshClient({ transport: radio, random });
    await client.connect();
    expect(radio.configNonces()).toEqual([7]);
  });

  it('parses unknown and malformed FromRadio frames leniently', async () => {
    const { radio, client } = await connected({ nodeNum: ALICE });
    const texts = collect(client, 'text');
    radio.injectRaw(Uint8Array.of(0x9a, 0x06, 0x02, 0x01, 0x02)); // unknown variant from newer firmware
    radio.injectRaw(Uint8Array.of(0xff, 0xff, 0xff)); // garbage
    radio.injectRaw(new Uint8Array(0)); // empty read
    radio.injectFromRadio({ payloadVariant: { case: 'logRecord', value: { message: 'x' } } });
    radio.injectFromRadio({ payloadVariant: { case: 'fileInfo', value: { fileName: '/prefs' } } });
    radio.injectPacket({
      from: BOB,
      id: 1,
      payloadVariant: { case: 'encrypted', value: Uint8Array.of(1, 2, 3) },
    });
    radio.injectData(BOB, Portnums.PortNum.POSITION_APP, Uint8Array.of(0xff));
    radio.injectText(BOB, 'still works');
    await tick();
    expect(client.state).toBe('ready');
    expect(texts.map((t) => t.text)).toEqual(['still works']);
  });
});

describe('handshake', () => {
  it('forgets the node DB when a different radio connects', async () => {
    const { radio, client } = await connected({ nodeNum: ALICE });
    radio.injectFromRadio({ payloadVariant: { case: 'nodeInfo', value: { num: CAROL } } });
    await tick();
    expect(client.nodes.has(CAROL)).toBe(true);
    radio.injectFromRadio({ payloadVariant: { case: 'myInfo', value: { myNodeNum: BOB } } });
    await tick();
    expect(client.nodes.has(CAROL)).toBe(false);
    expect(client.myNodeNum).toBe(BOB);
  });
});
