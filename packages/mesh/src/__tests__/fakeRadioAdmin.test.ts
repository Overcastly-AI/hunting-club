// RadioAdmin on its own: FakeRadio's local AdminMessages and reboots, with the phone link stood in
// for.

import { create } from '@bufbuild/protobuf';
import { Admin, Channel, Mesh } from '../protobufs';
import { FIRMWARE_REBOOT_DELAY_MS } from '../firmware';
import { RadioAdmin } from '../transports/fakeRadioAdmin';
import type { FakeRadioOptions } from '../transports/FakeTransport';
import { tick } from '../testing/fixtures';
import { radioState } from '../testing/fakeRadioFixtures';
import { fakeTimers } from '../testing/timers';

fakeTimers();

function setup(opts: Partial<FakeRadioOptions> = {}) {
  const state = radioState(opts);
  const calls: string[] = [];
  const link = { drop: () => calls.push('drop'), restore: () => calls.push('restore') };
  const admin = new RadioAdmin({ state, link });
  const apply = (v: Admin.AdminMessage['payloadVariant']) =>
    admin.apply(create(Admin.AdminMessageSchema, { payloadVariant: v }));
  return { state, admin, calls, apply };
}

describe('RadioAdmin: messages', () => {
  it('logs every message and keeps an edit in RAM until the commit', () => {
    const { state, apply } = setup();
    apply({ case: 'beginEditSettings', value: true });
    apply({ case: 'setOwner', value: create(Mesh.UserSchema, { longName: 'Alice' }) });
    expect(state.editing).toBe(true);
    expect(state.adminLog).toHaveLength(2);
    state.restoreSaved();
    expect(state.user.longName).not.toBe('Alice');
  });

  it('logs and ignores a message it has no handling for', () => {
    const { state, calls, apply } = setup();
    apply({ case: 'getOwnerRequest', value: true });
    expect(state.adminLog).toHaveLength(1);
    expect(calls).toEqual([]);
  });

  it('saves a channel outside an edit without rebooting', async () => {
    const { state, calls, apply } = setup();
    const channel = create(Channel.ChannelSchema, {
      index: 2,
      role: Channel.Channel_Role.SECONDARY,
      settings: { name: 'Two', psk: new Uint8Array(32) },
    });
    apply({ case: 'setChannel', value: channel });
    await tick(FIRMWARE_REBOOT_DELAY_MS);
    state.restoreSaved();
    expect(state.channels[2]!.settings!.name).toBe('Two');
    expect(calls).toEqual([]);
  });
});

describe('RadioAdmin: reboots', () => {
  it('drops the link at a commit, then reboots and brings it back', async () => {
    const { state, calls, apply } = setup();
    apply({ case: 'commitEditSettings', value: true });
    expect(calls).toEqual(['drop']);
    await tick();
    expect(state.reboots).toBe(1);
    expect(calls).toEqual(['drop', 'drop', 'restore']);
  });

  it('keeps the link up until a delayed reboot', async () => {
    const { state, calls, apply } = setup();
    apply({ case: 'setOwner', value: create(Mesh.UserSchema, { longName: 'Alice' }) });
    await tick(FIRMWARE_REBOOT_DELAY_MS - 1);
    expect(calls).toEqual([]);
    await tick(1);
    expect(state.reboots).toBe(1);
    expect(state.user.longName).toBe('Alice');
  });

  it('brings the link back rebootMs after a reboot', async () => {
    const { admin, calls } = setup({ rebootMs: 500 });
    admin.reboot();
    await tick(499);
    expect(calls).toEqual(['drop']);
    await tick(1);
    expect(calls).toEqual(['drop', 'restore']);
  });

  it('never reboots for a setting on a radio that does not model reboots', async () => {
    const { state, calls, apply } = setup({ reboots: false });
    apply({ case: 'commitEditSettings', value: true });
    await tick(FIRMWARE_REBOOT_DELAY_MS);
    expect(state.reboots).toBe(0);
    expect(calls).toEqual([]);
  });
});
