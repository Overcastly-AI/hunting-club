// PhoneLink on its own: the Transport side of FakeRadio, the config dump it builds from the
// radio's state and controls, and what it hands the rest of the radio.

import { Mesh, Portnums } from '../protobufs';
import { encodeFromRadio, encodePacket, heartbeat, wantConfig } from '../codec/radio';
import { PhoneLink, type PhoneTraffic } from '../transports/fakeRadioLink';
import { NODES, tick } from '../testing/fixtures';
import { controlsWith, phoneFrames, radioState, textPacket } from '../testing/fakeRadioFixtures';
import { fakeTimers } from '../testing/timers';

fakeTimers();

function setup(controls = controlsWith()) {
  const state = radioState();
  /** Handshakes answered when each new connection began. */
  const requestedAt: number[] = [];
  const traffic: PhoneTraffic = {
    configRequested: jest.fn(() => requestedAt.push(state.handshakes)),
    packet: jest.fn(),
  };
  const link = new PhoneLink({ state, controls, traffic });
  const phone = phoneFrames();
  const statuses: string[] = [];
  link.onFromRadio(phone.receive);
  link.onStatus((s) => statuses.push(s));
  return { state, traffic, link, phone, statuses, requestedAt };
}

async function connected(controls = controlsWith()) {
  const s = setup(controls);
  await s.link.connect();
  await s.link.write(wantConfig(1));
  await tick();
  return s;
}

describe('PhoneLink: what the phone writes', () => {
  it('records each write and hands packets on', async () => {
    const { state, traffic, link } = await connected();
    await link.write(encodePacket(textPacket(4)));
    await link.write(heartbeat());
    expect(state.writes.map((w) => w.payloadVariant.case)).toEqual([
      'wantConfigId',
      'packet',
      'heartbeat',
    ]);
    expect(traffic.packet).toHaveBeenCalledWith(expect.objectContaining({ id: 4 }));
  });

  it('starts a new connection before answering a want_config_id', async () => {
    const { state, requestedAt } = await connected();
    expect(requestedAt).toEqual([0]);
    expect(state.handshakes).toBe(1);
  });
});

describe('PhoneLink: the config dump', () => {
  it('reports the firmware version and metrics the controls give', async () => {
    const { phone } = await connected(
      controlsWith({ firmwareVersion: '2.6.0.abc', deviceMetrics: { batteryLevel: 50 } }),
    );
    const v = (c: string) => phone.frames.find((f) => f.payloadVariant.case === c)?.payloadVariant;
    expect(v('metadata')?.value).toMatchObject({ firmwareVersion: '2.6.0.abc' });
    expect(v('nodeInfo')?.value).toMatchObject({ deviceMetrics: { batteryLevel: 50 } });
  });

  it('holds packets until the dump is done', async () => {
    const { link, phone } = setup();
    await link.connect();
    link.injectData(NODES.bob, Portnums.PortNum.TEXT_MESSAGE_APP, Uint8Array.of(1));
    await tick();
    expect(phone.packets()).toEqual([]);
    await link.write(wantConfig(1));
    await tick();
    expect(phone.packets()).toHaveLength(1);
  });
});

describe('PhoneLink: the link', () => {
  it('drops and comes back once each, losing what was on its way', async () => {
    const { link, phone, statuses } = await connected();
    const before = phone.frames.length;
    link.deliverRaw(encodeFromRadio({ payloadVariant: { case: 'rebooted', value: true } }));
    link.drop();
    link.drop();
    link.restore();
    link.restore();
    await tick();
    expect(statuses).toEqual([
      'connecting',
      'connected',
      'disconnected',
      'connecting',
      'connected',
    ]);
    expect(phone.frames).toHaveLength(before);
  });

  it('stops sending to a listener that unsubscribed', async () => {
    const { link } = await connected();
    const heard = jest.fn();
    const off = link.onFromRadio(heard);
    off();
    link.deliverRaw(Uint8Array.of(1));
    await tick();
    expect(heard).not.toHaveBeenCalled();
  });
});

describe('PhoneLink: injected packets', () => {
  it('gives an injected packet a new id of the radio and its request id', async () => {
    const { state, link, phone } = await connected();
    const next = state.nextId() + 1;
    link.injectData(NODES.bob, Portnums.PortNum.ROUTING_APP, Uint8Array.of(), { requestId: 9 });
    await tick();
    const [p] = phone.frames
      .filter((f) => f.payloadVariant.case === 'packet')
      .map((f) => f.payloadVariant.value as Mesh.MeshPacket);
    expect(p).toMatchObject({ from: NODES.bob, id: next });
    expect(p!.payloadVariant.value).toMatchObject({ requestId: 9 });
  });
});
