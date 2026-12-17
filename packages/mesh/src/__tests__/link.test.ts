// Link on its own: status changes, the want_config_id handshake, the config dump and heartbeat.

import { Mesh } from '../protobufs';
import { decodeToRadio, encodeFromRadio } from '../codec/radio';
import { Link, type LinkTraffic } from '../link';
import { NodeDb } from '../nodeDb';
import { emittedOf, testContext } from '../testing/collaboratorFixtures';
import { NODES, tick } from '../testing/fixtures';
import { seededRandom } from '../testing/seededRandom';
import { fakeTimers } from '../testing/timers';

fakeTimers();

type FromRadioVariant = Parameters<typeof encodeFromRadio>[0]['payloadVariant'];

function setup() {
  const context = testContext();
  const writes: Mesh.ToRadio[] = [];
  const transport = {
    fail: false,
    write: jest.fn(async (bytes: Uint8Array) => {
      if (transport.fail) throw new Error('write failed');
      writes.push(decodeToRadio(bytes));
    }),
  };
  const traffic: jest.Mocked<LinkTraffic> = {
    up: jest.fn(),
    lost: jest.fn(),
    ready: jest.fn(),
    queueStatus: jest.fn(),
    packet: jest.fn(),
  };
  const db = new NodeDb(context);
  const link = new Link({
    ...context,
    transport,
    random: seededRandom(5),
    handshakeTimeoutMs: 10_000,
    db,
    traffic,
  });
  const nonces = () =>
    writes
      .filter((w) => w.payloadVariant.case === 'wantConfigId')
      .map((w) => w.payloadVariant.value);
  const hear = (v: FromRadioVariant) =>
    link.handleFromRadio(encodeFromRadio({ payloadVariant: v }));
  return { context, writes, transport, traffic, db, link, nonces, hear };
}

/** A link that is up, with its handshake asked for. */
function connected() {
  const s = setup();
  s.link.handleStatus('connected');
  return { ...s, nonce: s.nonces()[0] as number };
}

describe('Link: status', () => {
  it('starts the handshake when the link comes up', () => {
    const { context, link, traffic, nonces } = connected();
    expect(link.isUp).toBe(true);
    expect(link.state).toBe('configuring');
    expect(traffic.up).toHaveBeenCalledTimes(1);
    expect(nonces()).toHaveLength(1);
    expect(emittedOf(context.emitted, 'linkStatus')).toEqual(['connected']);
  });

  it('is connecting, then disconnected when the link drops', () => {
    const { link, traffic } = connected();
    link.handleStatus('connecting');
    expect(link.state).toBe('connecting');
    expect(link.isUp).toBe(false);
    link.handleStatus('disconnected');
    expect(link.state).toBe('disconnected');
    expect(traffic.lost).toHaveBeenCalledTimes(1);
  });

  it('says connecting on connect() only while the link is down, and closes', () => {
    const { link, context } = setup();
    link.connecting();
    expect(link.state).toBe('connecting');
    link.handleStatus('connected');
    link.connecting();
    expect(link.state).toBe('configuring');
    link.closed();
    expect(link.state).toBe('disconnected');
    expect(link.isUp).toBe(false);
    expect(emittedOf(context.emitted, 'state')).toEqual([
      'connecting',
      'configuring',
      'disconnected',
    ]);
  });
});

describe('Link: the handshake', () => {
  it('is ready on the config dump that answers its nonce', () => {
    const { context, link, traffic, db, nonce, hear } = connected();
    hear({ case: 'configCompleteId', value: nonce + 1 });
    expect(link.state).toBe('configuring');
    hear({ case: 'myInfo', value: { myNodeNum: NODES.alice } });
    hear({ case: 'configCompleteId', value: nonce });
    expect(link.state).toBe('ready');
    expect(emittedOf(context.emitted, 'ready')).toEqual([{ myNodeNum: NODES.alice }]);
    expect(traffic.ready).toHaveBeenCalledTimes(1);
    expect(db.myNodeNum).toBe(NODES.alice);
  });

  it('asks again with a new nonce when the dump stalls, not while it comes', async () => {
    const { context, nonces, hear } = connected();
    await tick(9_000);
    hear({ case: 'nodeInfo', value: { num: NODES.bob } });
    await tick(9_000);
    expect(nonces()).toHaveLength(1);
    await tick(1_000);
    expect(nonces()).toHaveLength(2);
    expect(nonces()[1]).not.toBe(nonces()[0]);
    expect(context.events).toContain('handshake.timeout');
  });

  it('logs a want_config_id the link failed to write', async () => {
    const s = setup();
    s.transport.fail = true;
    s.link.handleStatus('connected');
    await tick();
    expect(s.context.events).toContain('handshake.writeFailed');
  });

  it('starts over when the radio says it rebooted', () => {
    const { context, nonces, hear } = connected();
    hear({ case: 'rebooted', value: true });
    expect(nonces()).toHaveLength(2);
    expect(emittedOf(context.emitted, 'rebooted')).toHaveLength(1);
  });
});

describe('Link: what the radio says', () => {
  it('reads the config dump into the node DB', () => {
    const { db, hear } = connected();
    hear({ case: 'metadata', value: { firmwareVersion: '2.6.11' } });
    hear({ case: 'channel', value: { index: 1, settings: { name: 'Ridge' } } });
    hear({ case: 'config', value: { payloadVariant: { case: 'lora', value: { hopLimit: 4 } } } });
    hear({
      case: 'moduleConfig',
      value: { payloadVariant: { case: 'mqtt', value: { enabled: false } } },
    });
    expect(db.firmwareVersion).toBe('2.6.11');
    expect(db.channels.get(1)?.settings?.name).toBe('Ridge');
    expect(db.config.lora?.hopLimit).toBe(4);
    expect(db.moduleConfig.mqtt).toBeDefined();
  });

  it('hands on QueueStatus and live packets', () => {
    const { traffic, hear } = connected();
    hear({ case: 'queueStatus', value: { free: 3, maxlen: 16 } });
    hear({ case: 'packet', value: { from: NODES.bob, id: 9 } });
    expect(traffic.queueStatus.mock.calls[0]?.[0]).toMatchObject({ free: 3 });
    expect(traffic.packet.mock.calls[0]?.[0]).toMatchObject({ from: NODES.bob, id: 9 });
  });

  it('skips empty reads, logs undecodable frames and ignores parts it does not use', () => {
    const { context, link, traffic, hear } = connected();
    link.handleFromRadio(new Uint8Array());
    link.handleFromRadio(new Uint8Array([0xff, 0xff, 0xff]));
    hear({ case: 'logRecord', value: { message: 'x' } });
    expect(context.events).toContain('rx.undecodable');
    expect(traffic.packet).not.toHaveBeenCalled();
  });
});

describe('Link: heartbeat', () => {
  it('writes a heartbeat only while the link is up', async () => {
    const { link, writes } = setup();
    await link.heartbeat();
    expect(writes).toEqual([]);
    link.handleStatus('connected');
    await link.heartbeat();
    expect(writes.at(-1)?.payloadVariant.case).toBe('heartbeat');
  });
});
