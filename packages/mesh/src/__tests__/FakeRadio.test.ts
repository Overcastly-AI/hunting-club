// FakeRadio through its public API, from a bare phone end (no MeshClient): the phone link, the
// config dump, and what it hands the phone.

import { create } from '@bufbuild/protobuf';
import { Channel, Mesh } from '../protobufs';
import { heartbeat } from '../codec/radio';
import { FakeAir, FakeRadio, TEST_PSK } from '../transports/FakeTransport';
import { NODES, tick } from '../testing/fixtures';
import { phoneOn, radioWithPhone } from '../testing/fakeRadioFixtures';
import { fakeTimers } from '../testing/timers';

fakeTimers();

describe('FakeRadio: the phone link', () => {
  it('refuses a write before the phone connects', async () => {
    const radio = new FakeRadio({ nodeNum: NODES.alice });
    await expect(radio.write(heartbeat())).rejects.toThrow('FakeRadio: not connected');
  });

  it('reports connecting and connected once, however often the phone connects', async () => {
    const { radio, phone } = await radioWithPhone();
    await radio.connect();
    radio.restoreLink();
    expect(phone.statuses).toEqual(['connecting', 'connected']);
  });

  it('disconnects once, and sends nothing more after', async () => {
    const { radio, phone } = await radioWithPhone();
    const before = phone.frames.length;
    radio.injectText(NODES.bob, 'lost');
    await radio.disconnect();
    await radio.disconnect();
    radio.injectRaw(Uint8Array.of(1));
    await tick();
    expect(phone.statuses.slice(-1)).toEqual(['disconnected']);
    expect(phone.statuses.filter((s) => s === 'disconnected')).toHaveLength(1);
    expect(phone.frames).toHaveLength(before);
  });
});

describe('FakeRadio: the config dump', () => {
  it('sends the config dump in firmware order and counts handshakes', async () => {
    const { radio, phone } = await radioWithPhone();
    radio.knownNodes.set(NODES.bob, create(Mesh.UserSchema, { id: '!b0b00002' }));
    await phone.handshake(42);
    const cases = phone.frames.slice(-17).map((f) => f.payloadVariant.case);
    expect(cases).toEqual([
      'myInfo',
      'nodeInfo',
      'metadata',
      ...Array<string>(8).fill('channel'),
      'config',
      'config',
      'config',
      'moduleConfig',
      'nodeInfo',
      'configCompleteId',
    ]);
    expect(phone.frames.at(-1)!.payloadVariant.value).toBe(42);
    expect(radio.handshakes).toBe(2);
    expect(radio.configNonces()).toEqual([7, 42]);
  });

  it('holds packets heard before the handshake and replays them after it', async () => {
    const radio = new FakeRadio({ nodeNum: NODES.alice });
    await radio.connect();
    radio.injectText(NODES.bob, 'early');
    await tick();
    const phone = await phoneOn(radio);
    expect(phone.frames.at(-1)!.payloadVariant.case).toBe('packet');
    expect(phone.frames.at(-2)!.payloadVariant.case).toBe('configCompleteId');
  });
});

describe('FakeRadio: the link dropping', () => {
  it('drops the link and brings it back, losing what was sent meanwhile', async () => {
    const { radio, phone } = await radioWithPhone();
    const before = phone.frames.length;
    radio.injectRaw(Uint8Array.of(1));
    radio.dropLink();
    radio.dropLink();
    await tick();
    radio.restoreLink();
    expect(phone.statuses).toEqual([
      'connecting',
      'connected',
      'disconnected',
      'connecting',
      'connected',
    ]);
    expect(phone.frames).toHaveLength(before);
  });

  it('stops a flush when the link drops between frames', async () => {
    const { radio, phone } = await radioWithPhone();
    const before = phone.frames.length;
    radio.onFromRadio(() => radio.dropLink());
    radio.injectFromRadio({ payloadVariant: { case: 'rebooted', value: true } });
    radio.injectFromRadio({ payloadVariant: { case: 'rebooted', value: true } });
    await tick();
    expect(phone.frames).toHaveLength(before + 1);
  });
});

describe('FakeRadio: what it hands the phone', () => {
  it('answers a heartbeat with nothing', async () => {
    const { radio, phone } = await radioWithPhone();
    const before = phone.frames.length;
    await radio.write(heartbeat());
    await tick();
    expect(phone.frames).toHaveLength(before);
    expect(radio.writes.at(-1)!.payloadVariant.case).toBe('heartbeat');
  });

  it('reports its own telemetry in the next dump', async () => {
    const { radio, phone } = await radioWithPhone();
    radio.injectOwnTelemetry({ batteryLevel: 77 });
    await phone.handshake();
    const own = phone.frames.find(
      (f) => f.payloadVariant.case === 'nodeInfo' && f.payloadVariant.value.deviceMetrics,
    );
    expect(own?.payloadVariant.value).toMatchObject({ deviceMetrics: { batteryLevel: 77 } });
  });

  it('delivers injected frames, raw bytes and packets on any port', async () => {
    const { radio, phone } = await radioWithPhone();
    radio.injectFromRadio({ payloadVariant: { case: 'rebooted', value: true } });
    radio.injectTelemetry(NODES.bob, { voltage: 3.9 }, { hopLimit: 2 });
    radio.injectRouting(5, Mesh.Routing_Error.NO_ROUTE);
    await tick();
    expect(phone.frames.some((f) => f.payloadVariant.case === 'rebooted')).toBe(true);
    expect(phone.packets().at(-1)).toMatchObject({ from: NODES.bob, hopLimit: 2 });
    expect(phone.routing()).toEqual([
      { requestId: 5, error: Mesh.Routing_Error.NO_ROUTE, from: NODES.alice },
    ]);
  });
});

describe('FakeRadio: channels', () => {
  it('finds a channel by name and key, never a disabled one or another key', () => {
    const radio = new FakeRadio({
      nodeNum: NODES.alice,
      channels: [
        create(Channel.ChannelSettingsSchema, { name: 'Test', psk: TEST_PSK }),
        create(Channel.ChannelSettingsSchema, { name: '', psk: Uint8Array.of(1) }),
      ],
    });
    expect(radio.channelIndexFor('Test', TEST_PSK)).toBe(0);
    expect(radio.channelIndexFor('', Uint8Array.of(1))).toBe(1);
    expect(radio.channelIndexFor('LongFast', Uint8Array.of(1))).toBe(1);
    expect(radio.channelIndexFor('Test', Uint8Array.of(1))).toBe(-1);
    expect(radio.channelIndexFor('Tesu', TEST_PSK)).toBe(-1);
    radio.channels[1]!.role = Channel.Channel_Role.DISABLED;
    expect(radio.channelIndexFor('', Uint8Array.of(1))).toBe(-1);
  });
});

describe('FakeRadio: state a test sets', () => {
  it('reports the user, counters and air it was given', async () => {
    const { radio, phone } = await radioWithPhone();
    radio.user = create(Mesh.UserSchema, { ...radio.user, longName: 'Set by a test' });
    radio.handshakes = 0;
    radio.reboots = 5;
    const air = new FakeAir().attach(radio);
    await phone.handshake();
    const own = phone.frames.filter((f) => f.payloadVariant.case === 'nodeInfo').at(-1);
    expect(own?.payloadVariant.value).toMatchObject({ user: { longName: 'Set by a test' } });
    expect([radio.handshakes, radio.reboots, radio.air]).toEqual([1, 5, air]);
  });

  it('ends an edit a test opened when it reboots', () => {
    const radio = new FakeRadio({ nodeNum: NODES.alice });
    radio.editing = true;
    radio.reboot();
    expect(radio.editing).toBe(false);
  });
});
