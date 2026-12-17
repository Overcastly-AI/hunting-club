// RadioSettings on its own: admin packets, settings transactions and one change at a time.

import { create, type MessageInitShape } from '@bufbuild/protobuf';
import { Admin, Channel, Mesh } from '../protobufs';
import { PORT } from '../codec/ports';
import { decodeAdmin } from '../codec/radio';
import { NodeDb } from '../nodeDb';
import type { SendPacketInit } from '../outgoing';
import type { AdminMessage } from '../provisioning';
import { RadioSettings } from '../radioSettings';
import { testContext } from '../testing/collaboratorFixtures';
import { NODES, sentHandle, tick } from '../testing/fixtures';
import { cases } from '../testing/provisioningFixtures';
import { fakeTimers } from '../testing/timers';
import type { DeliveryResult } from '../meshClientTypes';

fakeTimers();

const { alice: ALICE, bob: BOB } = NODES;
const OWNER = { longName: 'Dawn Stand', shortName: 'DS' };

function setup(result: DeliveryResult = { status: 'acked', by: ALICE, implicit: true }) {
  const db = new NodeDb(testContext());
  db.applyMyInfo(ALICE);
  const sent: SendPacketInit[] = [];
  const send = jest.fn((init: SendPacketInit) => {
    sent.push(init);
    return sentHandle(result, sent.length);
  });
  const gate = { open: true, waiting: [] as (() => void)[] };
  const settled = jest.fn(() =>
    gate.open ? Promise.resolve() : new Promise<void>((r) => gate.waiting.push(r)),
  );
  const settings = new RadioSettings({ send, settled, db });
  const admins = () => sent.map((s) => decodeAdmin(s.payload));
  return { db, sent, settled, gate, settings, admins };
}

const admin = (
  v: MessageInitShape<typeof Admin.AdminMessageSchema>['payloadVariant'],
): AdminMessage => create(Admin.AdminMessageSchema, { payloadVariant: v });

describe('RadioSettings: admin packets', () => {
  it('sends to our own radio by default, awaiting its Routing reply', () => {
    const { sent, settings } = setup();
    settings.sendAdmin({ payloadVariant: { case: 'getOwnerRequest', value: true } });
    settings.sendAdmin({ payloadVariant: { case: 'getOwnerRequest', value: true } }, BOB);
    expect(sent[0]).toMatchObject({
      portnum: PORT.admin,
      to: ALICE,
      wantAck: false,
      wantResponse: true,
      awaitRouting: true,
    });
    expect(sent[0]).not.toHaveProperty('edit');
    expect(sent[1]?.to).toBe(BOB);
  });

  it('marks a begin...commit run as one transaction, a new one each time', () => {
    const { sent, settings } = setup();
    const run = [
      admin({ case: 'beginEditSettings', value: true }),
      admin({ case: 'setOwner', value: OWNER }),
      admin({ case: 'commitEditSettings', value: true }),
    ];
    settings.sendAdminMessages(run);
    settings.sendAdminMessages(run);
    expect(sent.map((s) => s.edit)).toEqual([
      { txn: 1, edit: 'begin' },
      { txn: 1 },
      { txn: 1, edit: 'commit' },
      { txn: 2, edit: 'begin' },
      { txn: 2 },
      { txn: 2, edit: 'commit' },
    ]);
  });

  it('keeps our copy of the channels in step with a lone set_channel the radio took', async () => {
    const { db, settings } = setup();
    const channel = create(Channel.ChannelSchema, { index: 3, settings: { name: 'Creek' } });
    settings.sendAdminMessages([admin({ case: 'setChannel', value: channel })]);
    await tick();
    expect(db.channels.get(3)).toBe(channel);
  });
});

describe('RadioSettings: one change at a time', () => {
  it('waits for the radio to settle before and after each change', async () => {
    const { settled, gate, settings, admins } = setup();
    gate.open = false;
    const done = settings.setOwner(OWNER);
    await tick();
    expect(admins()).toEqual([]);
    gate.open = true;
    gate.waiting.splice(0).forEach((go) => go());
    await expect(done).resolves.toEqual({ written: 3 });
    expect(cases(admins())).toEqual(['beginEditSettings', 'setOwner', 'commitEditSettings']);
    expect(settled).toHaveBeenCalledTimes(2);
  });

  it('builds each change from the config as it is when its turn comes', async () => {
    const { db, settings } = setup();
    const seen: (string | undefined)[] = [];
    const first = settings.applySettings((current) => {
      seen.push(current.owner?.longName);
      return [];
    });
    db.applyNodeInfo(create(Mesh.NodeInfoSchema, { num: ALICE, user: { longName: 'Later' } }));
    const second = settings.applySettings((current) => {
      seen.push(current.owner?.longName);
      return [];
    });
    await expect(first).resolves.toEqual({ written: 0 });
    await expect(second).resolves.toEqual({ written: 0 });
    expect(seen).toEqual(['Later', 'Later']);
  });

  it('reports the first part the radio did not take', async () => {
    const failed = { status: 'failed', code: 1, reason: 'X', problem: 'radio' } as const;
    const { settings } = setup(failed);
    await expect(settings.setOwner(OWNER)).resolves.toEqual({ written: 3, failed });
  });

  it('cancels a change still waiting when the client closes', async () => {
    const { gate, settings, admins } = setup();
    gate.open = false;
    const done = settings.setOwner(OWNER);
    await tick();
    settings.close();
    gate.waiting.splice(0).forEach((go) => go());
    await expect(done).resolves.toEqual({ written: 0, failed: { status: 'cancelled' } });
    expect(admins()).toEqual([]);
  });
});

describe('RadioSettings: our own node and provisioning plans', () => {
  it('puts the new owner on our own node record at once', () => {
    const { db, settings } = setup();
    db.applyNodeInfo(create(Mesh.NodeInfoSchema, { num: ALICE, user: { longName: 'Old' } }));
    void settings.setOwner(OWNER);
    expect(db.nodes.get(ALICE)?.user).toMatchObject(OWNER);
  });

  it('writes nothing for a plan that is gone when its turn comes', async () => {
    const { settings, admins } = setup();
    await expect(settings.provision(() => undefined)).resolves.toEqual({ written: 0 });
    expect(admins()).toEqual([]);
  });
});
