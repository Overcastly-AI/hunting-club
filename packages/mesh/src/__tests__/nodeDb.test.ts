// NodeDb on its own: what the radio's config dump says, forgotten positions and the radio config.

import { create } from '@bufbuild/protobuf';
import { Channel, Config, Mesh, ModuleConfig } from '../protobufs';
import { PUBLIC_KEY_BYTES } from '../codec/radio';
import { NodeDb } from '../nodeDb';
import { emittedOf, livePacket, testContext } from '../testing/collaboratorFixtures';
import { NODES } from '../testing/fixtures';
import { fakeTimers } from '../testing/timers';

fakeTimers();

const { alice: ALICE, bob: BOB, carol: CAROL } = NODES;

function setup() {
  const context = testContext();
  const db = new NodeDb(context);
  db.applyMyInfo(ALICE);
  return { context, db };
}

const nodeInfo = (init: Parameters<typeof create<typeof Mesh.NodeInfoSchema>>[1]) =>
  create(Mesh.NodeInfoSchema, init);

describe('NodeDb: our radio', () => {
  it('knows its node number, and forgets the node DB of a different radio', () => {
    const { db } = setup();
    db.applyNodeInfo(nodeInfo({ num: BOB }));
    db.applyMyInfo(ALICE);
    expect(db.nodes.has(BOB)).toBe(true);
    db.applyMyInfo(CAROL);
    expect(db.myNodeNum).toBe(CAROL);
    expect(db.nodes.size).toBe(0);
  });

  it('takes a packet from 0 as from our own radio', () => {
    const { db } = setup();
    expect(db.originOf(livePacket(0, 1, new Uint8Array()))).toBe(ALICE);
    expect(db.originOf(livePacket(BOB, 1, new Uint8Array()))).toBe(BOB);
  });

  it('gives the radio config a read-modify-write starts from', () => {
    const { db } = setup();
    expect(db.currentRadioConfig).toEqual({});
    db.applyNodeInfo(nodeInfo({ num: ALICE, user: { longName: 'Alice', shortName: 'AL' } }));
    db.applyConfig({
      case: 'config',
      value: create(Config.ConfigSchema, {
        payloadVariant: { case: 'lora', value: { hopLimit: 3 } },
      }),
    });
    db.applyConfig({ case: 'moduleConfig', value: create(ModuleConfig.ModuleConfigSchema) });
    db.channels.set(0, create(Channel.ChannelSchema, { index: 0 }));
    expect(db.currentRadioConfig).toMatchObject({
      owner: { longName: 'Alice', shortName: 'AL', isLicensed: false },
      lora: { hopLimit: 3 },
      channels: db.channels,
    });
    expect(db.moduleConfig).toEqual({});
  });
});

describe('NodeDb: the node list', () => {
  it('keeps what the node list says, dating our own metrics now', () => {
    const { context, db } = setup();
    db.applyNodeInfo(
      nodeInfo({ num: ALICE, deviceMetrics: { batteryLevel: 80 }, lastHeard: 100, snr: 6 }),
    );
    db.applyNodeInfo(nodeInfo({ num: BOB, deviceMetrics: { batteryLevel: 50 }, lastHeard: 200 }));
    expect(db.nodes.get(ALICE)).toMatchObject({ deviceMetricsAt: Date.now(), snr: 6 });
    expect(db.nodes.get(BOB)).toMatchObject({ deviceMetricsAt: 200_000, lastHeard: 200 });
    expect(emittedOf(context.emitted, 'nodeinfo')).toHaveLength(2);
  });

  it('drops an older RSSI when the node list brings an SNR alone', () => {
    const { db } = setup();
    db.updateNode(BOB, (n) => {
      n.rssi = -90;
    });
    db.applyNodeInfo(nodeInfo({ num: BOB, snr: 4, hopsAway: 2 }));
    expect(db.nodes.get(BOB)).toEqual({ num: BOB, snr: 4, hopsAway: 2 });
  });

  it('knows whether it has a node’s public key', () => {
    const { db } = setup();
    db.applyNodeInfo(
      nodeInfo({ num: BOB, user: { publicKey: new Uint8Array(PUBLIC_KEY_BYTES).fill(1) } }),
    );
    expect(db.hasPublicKey(BOB)).toBe(true);
    expect(db.hasPublicKey(CAROL)).toBe(false);
  });
});

describe('NodeDb: forgotten positions', () => {
  const position = (timeSeconds: number) => ({ latitudeI: 1, longitudeI: 2, time: timeSeconds });

  it('forgets a node’s position, and the node list never brings an older one back', () => {
    const { db } = setup();
    db.applyNodeInfo(nodeInfo({ num: BOB, position: position(10) }));
    db.forgetPosition(BOB);
    expect(db.nodes.get(BOB)?.position).toBeUndefined();
    db.applyNodeInfo(nodeInfo({ num: BOB, position: position(10) }));
    expect(db.nodes.get(BOB)?.position).toBeUndefined();
    db.applyNodeInfo(nodeInfo({ num: BOB, position: position(Date.now() / 1000 + 60) }));
    expect(db.nodes.get(BOB)?.position).toBeDefined();
  });

  it('keeps the node list’s position again once a live one is heard', () => {
    const { db } = setup();
    db.forgetPosition(BOB);
    db.positionHeard(BOB);
    db.applyNodeInfo(nodeInfo({ num: BOB, position: position(10) }));
    expect(db.nodes.get(BOB)?.position).toBeDefined();
  });

  it('never forgets our own position, and adds no record for a node it never had', () => {
    const { context, db } = setup();
    db.applyNodeInfo(nodeInfo({ num: ALICE, position: position(10) }));
    db.forgetPosition(ALICE);
    db.forgetPosition(CAROL);
    expect(db.nodes.get(ALICE)?.position).toBeDefined();
    expect(db.nodes.has(CAROL)).toBe(false);
    expect(emittedOf(context.emitted, 'nodeinfo')).toHaveLength(1);
  });
});
