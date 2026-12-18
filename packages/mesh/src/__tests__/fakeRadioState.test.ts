// RadioState on its own: FakeRadio's settings at boot, its packet ids, flash and what decides
// whether it can transmit and whom it can hear.

import { create } from '@bufbuild/protobuf';
import { Channel, Config, Mesh } from '../protobufs';
import { nodeId } from '../codec/radio';
import { defaultLoRaConfig } from '../codec/channelUrl';
import { fakePublicKey } from '../transports/FakeTransport';
import { NODES } from '../testing/fixtures';
import { radioState } from '../testing/fakeRadioFixtures';

describe('RadioState: at boot', () => {
  it('names the radio after its node number, with its fake key', () => {
    const state = radioState();
    expect(state.user).toMatchObject({
      id: nodeId(NODES.alice),
      longName: `Node ${NODES.alice.toString(16)}`,
      shortName: NODES.alice.toString(16).slice(-4),
      publicKey: fakePublicKey(NODES.alice),
    });
    expect(radioState({ pki: false }).user.publicKey).toHaveLength(0);
  });

  it('has the Test channel as PRIMARY and every other slot disabled', () => {
    const roles = radioState().channels.map((c) => c!.role);
    expect(roles).toEqual([
      Channel.Channel_Role.PRIMARY,
      ...Array<Channel.Channel_Role>(7).fill(Channel.Channel_Role.DISABLED),
    ]);
  });

  it('makes up packet ids in a range of its own', () => {
    const alice = radioState();
    const bob = radioState({ nodeNum: NODES.bob });
    const first = alice.nextId();
    expect(alice.nextId()).toBe(first + 1);
    expect(bob.nextId() >>> 20).not.toBe(first >>> 20);
  });
});

describe('RadioState: flash', () => {
  it('restores what was saved, and ends an open transaction', () => {
    const state = radioState({ longName: 'Saved' });
    state.editing = true;
    state.channels[1] = create(Channel.ChannelSchema, {
      index: 1,
      role: Channel.Channel_Role.SECONDARY,
    });
    state.config.lora = create(Config.Config_LoRaConfigSchema, { hopLimit: 7 });
    state.user = create(Mesh.UserSchema, { ...state.user, longName: 'Unsaved' });
    state.restoreSaved();
    expect(state.editing).toBe(false);
    expect(state.channels[1]?.role).toBe(Channel.Channel_Role.DISABLED);
    expect(state.lora.hopLimit).toBe(defaultLoRaConfig().hopLimit);
    expect(state.user.longName).toBe('Saved');
  });

  it('keeps what was saved since', () => {
    const state = radioState();
    state.config.lora = create(Config.Config_LoRaConfigSchema, { hopLimit: 7 });
    state.save();
    state.restoreSaved();
    expect(state.lora.hopLimit).toBe(7);
  });

  it('finds no GPS at boot on a radio that has none', () => {
    const state = radioState({ gpsPresent: false });
    state.config.position = create(Config.Config_PositionConfigSchema, {
      gpsMode: Config.Config_PositionConfig_GpsMode.ENABLED,
    });
    state.save();
    state.restoreSaved();
    expect(state.position.gpsMode).toBe(Config.Config_PositionConfig_GpsMode.NOT_PRESENT);
  });
});

describe('RadioState: the air', () => {
  it('transmits only with a region, transmit on and a PRIMARY channel', () => {
    const state = radioState();
    expect(state.canTransmit).toBe(true);
    state.channels[0]!.role = Channel.Channel_Role.SECONDARY;
    expect(state.canTransmit).toBe(false);
  });

  it('hears on its region, modem and frequency slot', () => {
    const state = radioState();
    const slot = state.airSlot;
    state.config.lora = create(Config.Config_LoRaConfigSchema, {
      ...defaultLoRaConfig(),
      usePreset: false,
      bandwidth: 125,
      spreadFactor: 12,
      codingRate: 8,
    });
    expect(state.airSlot).toMatch(/\/c125\/12\/8\//);
    state.config.lora = create(Config.Config_LoRaConfigSchema, {
      ...defaultLoRaConfig(),
      overrideFrequency: 915.5,
    });
    expect(state.airSlot).toMatch(/\/f915\.5$/);
    expect(state.airSlot).not.toBe(slot);
  });

  it('records what firmware would refuse', () => {
    const state = radioState();
    state.violation('lora.hopLimit');
    expect(state.violations).toEqual(['lora.hopLimit']);
  });
});
