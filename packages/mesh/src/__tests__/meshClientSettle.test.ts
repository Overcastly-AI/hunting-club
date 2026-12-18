// Characterization of MeshClient's settings transactions and the wait for a reboot, on paths the
// other suites don't reach: a commit the radio takes without rebooting, a commit the link fails,
// a lone set_channel, admin requests whose Routing reply never comes, and close() mid-reboot.

import { create } from '@bufbuild/protobuf';
import { Admin, Channel } from '../protobufs';
import { REBOOT_SETTLE_MS } from '../MeshClient';
import { eventLog } from '../testing/meshClientFixtures';
import { PORT } from '../codec/ports';
import { decodeAdmin, decodeToRadio } from '../codec/radio';
import type { AdminMessage } from '../provisioning';
import type { FakeRadio } from '../transports/FakeTransport';
import { NODES, connectedClient, swallowWrites, tick } from '../testing/fixtures';
import { fakeTimers } from '../testing/timers';

fakeTimers();

const OWNER = { longName: 'Dawn Stand', shortName: 'DS' };

/** The admin message a write carries, if it is one. */
function adminOf(bytes: Uint8Array): AdminMessage | undefined {
  const v = decodeToRadio(bytes).payloadVariant;
  if (v.case !== 'packet' || v.value.payloadVariant.case !== 'decoded') return undefined;
  const data = v.value.payloadVariant.value;
  return Number(data.portnum) === PORT.admin ? decodeAdmin(data.payload) : undefined;
}

/** The link fails every write of a commit_edit_settings (the radio never gets it). */
function failCommitWrites(radio: FakeRadio): void {
  const write = radio.write.bind(radio);
  radio.write = async (b) => {
    if (adminOf(b)?.payloadVariant.case === 'commitEditSettings') throw new Error('write failed');
    return write(b);
  };
}

/** Watches a promise without awaiting it, so a test can assert it settled instead of hanging. */
function settles<T>(promise: Promise<T>) {
  const state: { done: boolean; value?: T } = { done: false };
  void promise.then((value) => Object.assign(state, { done: true, value }));
  return { isSettled: () => state.done, outcome: () => state.value };
}

const lonelyChannel = (index: number, name: string) =>
  create(Channel.ChannelSchema, {
    index,
    role: Channel.Channel_Role.SECONDARY,
    settings: { name, psk: new Uint8Array(16).fill(index) },
  });

/** begin, set_owner, commit: one settings transaction. */
const ownerTransaction = (): AdminMessage[] => [
  create(Admin.AdminMessageSchema, { payloadVariant: { case: 'beginEditSettings', value: true } }),
  create(Admin.AdminMessageSchema, { payloadVariant: { case: 'setOwner', value: OWNER } }),
  create(Admin.AdminMessageSchema, { payloadVariant: { case: 'commitEditSettings', value: true } }),
];

const setChannel = (channel: Channel.Channel): AdminMessage =>
  create(Admin.AdminMessageSchema, { payloadVariant: { case: 'setChannel', value: channel } });

describe('MeshClient settings: a commit the radio takes without rebooting', () => {
  it('holds writes until REBOOT_SETTLE_MS has passed, then settles and goes on', async () => {
    const { events, log } = eventLog();
    const { radio, client } = await connectedClient({ reboots: false }, { log });
    const done = client.setOwner(OWNER);
    await tick(2_000);
    let settled = false;
    void client.settled().then(() => (settled = true));
    const text = client.sendText('after the commit');
    await tick(2_000);
    expect(settled).toBe(false);
    expect(client.pendingCount).toBe(1);
    expect(radio.sentPackets().some((p) => p.id === text.id)).toBe(false);

    await tick(REBOOT_SETTLE_MS);
    expect(events).toContain('radio.noReboot');
    expect(settled).toBe(true);
    await expect(done).resolves.toEqual({ written: 3 });
    await expect(text.written).resolves.toBe(true);
    expect(radio.reboots).toBe(0);
  });
});

describe('MeshClient settings: a commit the link fails', () => {
  it('fails the whole transaction, expects no reboot, and settles at once', async () => {
    const { radio, client } = await connectedClient();
    failCommitWrites(radio);
    const handles = client.sendAdminMessages(ownerTransaction());
    await tick(5_000);
    const results = await Promise.all(handles.map((h) => h.result));
    expect(results.map((r) => r.status)).toEqual(['acked', 'acked', 'failed']);
    expect(results[2]).toEqual({
      status: 'failed',
      code: 0,
      reason: 'WRITE_FAILED',
      problem: 'radio',
    });
    await expect(handles[2]!.written).resolves.toBe(false);
    let settled = false;
    void client.settled().then(() => (settled = true));
    await tick();
    expect(settled).toBe(true);
    expect(radio.reboots).toBe(0);
  });

  it('cuts the parts still waiting on the radio when the link drops before the commit', async () => {
    const { radio, client } = await connectedClient();
    swallowWrites(radio);
    const handles = client.sendAdminMessages(ownerTransaction());
    await tick(250);
    radio.dropLink();
    await tick();
    const results = await Promise.all(handles.map((h) => h.result));
    expect(results).toEqual([
      { status: 'failed', code: 0, reason: 'LINK_LOST', problem: 'radio' },
      { status: 'failed', code: 0, reason: 'LINK_LOST', problem: 'radio' },
      { status: 'failed', code: 0, reason: 'LINK_LOST', problem: 'radio' },
    ]);
    expect(await Promise.all(handles.map((h) => h.written))).toEqual([true, true, false]);
  });
});

describe('MeshClient settings: a lone set_channel', () => {
  it('keeps our copy of the channels in step once the radio took it', async () => {
    const { radio, client } = await connectedClient();
    const [handle] = client.sendAdminMessages([setChannel(lonelyChannel(2, 'Ridge'))]);
    await tick(1_000);
    await expect(handle!.result).resolves.toMatchObject({ status: 'acked' });
    expect(client.channels.get(2)?.settings?.name).toBe('Ridge');
    expect(radio.channels[2]?.settings?.name).toBe('Ridge');
    expect(radio.reboots).toBe(0);
  });

  it('leaves our copy alone when the radio did not take it', async () => {
    const { radio, client } = await connectedClient();
    radio.refuseAdmin = () => true;
    const [handle] = client.sendAdminMessages([setChannel(lonelyChannel(2, 'Ridge'))]);
    await tick(1_000);
    await expect(handle!.result).resolves.toMatchObject({ status: 'failed' });
    expect(client.channels.get(2)?.settings?.name).not.toBe('Ridge');
  });
});

describe('MeshClient.sendAdmin', () => {
  it('sends to our own radio by default, and to another node when asked', async () => {
    const { radio, client } = await connectedClient();
    const own = client.sendAdmin({ payloadVariant: { case: 'getOwnerRequest', value: true } });
    const remote = client.sendAdmin(
      { payloadVariant: { case: 'getOwnerRequest', value: true } },
      { to: NODES.bob },
    );
    await tick(1_000);
    const sent = radio.sentPackets();
    expect(sent.find((p) => p.id === own.id)).toMatchObject({ to: NODES.alice, wantAck: false });
    expect(sent.find((p) => p.id === remote.id)).toMatchObject({ to: NODES.bob });
    await expect(own.result).resolves.toMatchObject({ status: 'acked' });
  });

  it('settles a request our radio took as sent when the link drops before its reply', async () => {
    const { radio, client } = await connectedClient();
    swallowWrites(radio);
    const handle = client.sendAdmin({ payloadVariant: { case: 'getOwnerRequest', value: true } });
    await tick(250);
    radio.injectFromRadio({
      payloadVariant: {
        case: 'queueStatus',
        value: { res: 0, free: 15, maxlen: 16, meshPacketId: handle.id },
      },
    });
    await tick();
    radio.dropLink();
    await tick();
    await expect(handle.result).resolves.toEqual({ status: 'sent' });
  });
});

describe('MeshClient settings: close()', () => {
  it('lets a settings change waiting on a reboot give up as cancelled', async () => {
    const { radio, client } = await connectedClient({ rebootMs: 60_000 });
    const transaction = client.sendAdminMessages(ownerTransaction());
    await tick(2_000);
    expect(radio.reboots).toBe(1);
    const waiting = client.setOwner({ longName: 'Creek Bottom', shortName: 'CB' });
    await tick();
    await client.close();
    await expect(waiting).resolves.toEqual({ written: 0, failed: { status: 'cancelled' } });
    const results = await Promise.all(transaction.map((h) => h.result));
    expect(results.map((r) => r.status)).toEqual(['acked', 'acked', 'sent']);
    expect(client.state).toBe('disconnected');
  });

  it('writes nothing for a provisioning plan that is gone when its turn comes', async () => {
    const { radio, client } = await connectedClient();
    const before = radio.adminLog.length;
    await expect(client.provision(() => undefined)).resolves.toEqual({ written: 0 });
    expect(radio.adminLog.length).toBe(before);
  });
});

describe('MeshClient settings: close() before a change is sent', () => {
  it('settles a queued change, and the one behind it, that close() cuts off before sending', async () => {
    const { radio, client } = await connectedClient();
    // The radio's TX queue is full: the change's messages wait in our send queue.
    radio.injectFromRadio({
      payloadVariant: { case: 'queueStatus', value: { res: 0, free: 0, maxlen: 16 } },
    });
    const before = radio.adminLog.length;
    const queued = settles(client.setOwner(OWNER));
    const behind = settles(client.setOwner({ longName: 'Creek Bottom', shortName: 'CB' }));
    await tick();
    expect(client.pendingCount).toBe(3);
    await client.close();
    await tick();
    expect(queued.outcome()).toEqual({ written: 3, failed: { status: 'cancelled' } });
    expect(behind.outcome()).toEqual({ written: 0, failed: { status: 'cancelled' } });
    expect(radio.adminLog.length).toBe(before);
  });

  it('settles settled() and new changes after close(), even with a reboot under way', async () => {
    const { client } = await connectedClient({ rebootMs: 60_000 });
    client.sendAdminMessages(ownerTransaction());
    await tick(2_000);
    await client.close();
    const settledAfter = settles(client.settled());
    const changeAfter = settles(client.setOwner(OWNER));
    await tick();
    expect(settledAfter.isSettled()).toBe(true);
    expect(changeAfter.outcome()).toEqual({ written: 0, failed: { status: 'cancelled' } });
  });
});
