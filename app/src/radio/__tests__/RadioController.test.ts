import { FakeAir, FakeRadio, seededRandom } from '@huntclub/mesh/testing';

import {
  backgroundSpy,
  FOUND_RADIO,
  memoryStore,
  RADIO_A,
  RADIO_B,
  REMEMBERED_RADIO,
} from '../../test-utils/radioFixtures';
import type { BluetoothAccess } from '../../permissions/bluetooth';
import { fakeAway } from '../../test-utils/fakeAway';
import { RadioController, type RadioSnapshot } from '../RadioController';

/** One phone: a controller whose transport is the given FakeRadio. */
function phone(radio: FakeRadio, store = memoryStore(), seed = 1) {
  const background = backgroundSpy();
  const controller = new RadioController({
    store,
    background,
    createTransport: () => radio,
    clientOptions: { random: seededRandom(seed), pacingMs: 0 },
    now: () => 1_000,
  });
  return { controller, store, background };
}

/** Waits until the snapshot matches (FakeRadio answers asynchronously). */
function until(
  controller: RadioController,
  check: (s: RadioSnapshot) => boolean,
): Promise<RadioSnapshot> {
  return new Promise((resolve) => {
    if (check(controller.getSnapshot())) return resolve(controller.getSnapshot());
    const off = controller.subscribe(() => {
      const s = controller.getSnapshot();
      if (check(s)) {
        off();
        resolve(s);
      }
    });
  });
}

describe('RadioController with the mesh FakeRadio', () => {
  it('pairs, reads radio info and channels, remembers the radio and starts the background link', async () => {
    const radio = new FakeRadio(RADIO_A);
    const { controller, store, background } = phone(radio);

    await controller.pair(FOUND_RADIO);
    const s = await until(controller, (x) => x.link === 'ready' && x.radio !== null);

    expect(s.radio).toEqual(
      expect.objectContaining({
        nodeNum: RADIO_A.nodeNum,
        nodeId: '!1a2b3c4d',
        longName: 'Jake radio',
        shortName: 'JK',
        firmwareVersion: radio.firmwareVersion,
      }),
    );
    expect(s.channels).toEqual([{ index: 0, name: 'Test', primary: true }]);
    expect(store.value).toEqual({
      peripheralId: FOUND_RADIO.id,
      name: FOUND_RADIO.name,
      pairedAt: 1_000,
    });
    expect(s.pairedRadio).toEqual(store.value);
    expect(background.running).toBe(true);
    await controller.dispose();
  });

  it('reconnects to the remembered radio on launch', async () => {
    const radio = new FakeRadio(RADIO_A);
    const { controller } = phone(
      radio,
      memoryStore({ peripheralId: 'X', name: 'Old', pairedAt: 1 }),
    );

    await controller.init();
    const s = await until(controller, (x) => x.link === 'ready');

    expect(s.pairedRadio?.name).toBe('Old');
    expect(radio.handshakes).toBe(1);
    await controller.dispose();
  });

  it('starts the background link before the link is up, on launch and when pairing', async () => {
    for (const begin of [
      (c: RadioController) => c.init(),
      (c: RadioController) => c.pair(FOUND_RADIO),
    ]) {
      const radio = new FakeRadio(RADIO_A);
      const { controller, background } = phone(radio, memoryStore(REMEMBERED_RADIO));
      let runningAtConnect: boolean | undefined;
      const connect = radio.connect.bind(radio);
      jest.spyOn(radio, 'connect').mockImplementation(() => {
        runningAtConnect = background.running;
        return connect();
      });

      await begin(controller);

      expect(runningAtConnect).toBe(true);
      await controller.dispose();
      expect(background.running).toBe(false);
    }
  });

  it('stays unpaired on launch when no radio is remembered', async () => {
    const { controller } = phone(new FakeRadio(RADIO_A));
    await controller.init();
    expect(controller.getSnapshot().link).toBe('none');
  });

  it('exposes each session’s MeshClient, and two phones hear each other over the air', async () => {
    const a = new FakeRadio(RADIO_A);
    const b = new FakeRadio(RADIO_B);
    new FakeAir().attach(a, b);
    const phoneA = phone(a, memoryStore(), 1);
    const phoneB = phone(b, memoryStore(), 2);
    await phoneA.controller.pair(FOUND_RADIO);
    await phoneB.controller.pair({ ...FOUND_RADIO, id: '11:22:33:44:55:66' });
    await until(phoneA.controller, (x) => x.link === 'ready');
    await until(phoneB.controller, (x) => x.link === 'ready');

    // Each phone's client sees the other's radio over the air.
    const clientA = phoneA.controller.client!;
    const heard = new Promise<string>((resolve) =>
      phoneB.controller.client!.on('text', (e) => resolve(e.text)),
    );
    clientA.sendText('Seeing deer');
    await expect(heard).resolves.toBe('Seeing deer');

    await phoneA.controller.dispose();
    await phoneB.controller.dispose();
  });

  it('shows the link dropping and the handshake re-running after the radio comes back', async () => {
    const radio = new FakeRadio(RADIO_A);
    const { controller } = phone(radio);
    await controller.pair(FOUND_RADIO);
    await until(controller, (x) => x.link === 'ready');

    radio.dropLink();
    expect(controller.getSnapshot().link).toBe('disconnected');

    radio.restoreLink();
    await until(controller, (x) => x.link === 'ready');
    expect(radio.handshakes).toBe(2);
    await controller.dispose();
  });

  it('does not remember a radio it could not connect to', async () => {
    const radio = new FakeRadio(RADIO_A);
    jest.spyOn(radio, 'connect').mockRejectedValueOnce(new Error('Wrong PIN'));
    const { controller, store, background } = phone(radio);

    await expect(controller.pair(FOUND_RADIO)).rejects.toThrow('Wrong PIN');

    expect(store.value).toBeNull();
    expect(controller.getSnapshot().pairedRadio).toBeNull();
    expect(controller.getSnapshot().link).toBe('disconnected');
    expect(background.running).toBe(false);
  });

  it('forgets the radio: disconnects, clears storage and stops the background link', async () => {
    const radio = new FakeRadio(RADIO_A);
    const { controller, store, background } = phone(radio);
    await controller.pair(FOUND_RADIO);
    await until(controller, (x) => x.link === 'ready');

    await controller.forget();

    expect(store.value).toBeNull();
    expect(background.running).toBe(false);
    expect(controller.getSnapshot()).toEqual(
      expect.objectContaining({ link: 'none', pairedRadio: null, radio: null }),
    );
  });

  it('surfaces reconnecting and re-pair hints from the transport', async () => {
    const radio = new FakeRadio(RADIO_A);
    let reconnecting = () => {};
    let repair = () => {};
    const transport = Object.assign(radio, {
      onReconnecting: (cb: () => void) => ((reconnecting = cb), () => {}),
      onRepairNeeded: (cb: () => void) => ((repair = cb), () => {}),
    });
    const controller = new RadioController({
      store: memoryStore(),
      background: backgroundSpy(),
      createTransport: () => transport,
      clientOptions: { random: seededRandom(3) },
    });
    await controller.pair(FOUND_RADIO);
    await until(controller, (x) => x.link === 'ready');

    radio.dropLink();
    reconnecting();
    expect(controller.getSnapshot().link).toBe('reconnecting');
    repair();
    expect(controller.getSnapshot().repairNeeded).toBe(true);
    await controller.dispose();
  });
});

describe('RadioController and the Bluetooth permission', () => {
  /** A phone with a remembered radio whose Bluetooth permission the test sets. */
  function permissionPhone(access: BluetoothAccess, askBluetooth = async () => true) {
    const radio = new FakeRadio(RADIO_A);
    const background = backgroundSpy();
    const away = fakeAway(false);
    const permission = { access };
    const createTransport = jest.fn(() => radio);
    const controller = new RadioController({
      store: memoryStore(REMEMBERED_RADIO),
      background,
      createTransport,
      clientOptions: { random: seededRandom(4), pacingMs: 0 },
      bluetoothAccess: async () => permission.access,
      askBluetooth,
      away,
    });
    return { radio, background, away, permission, createTransport, controller };
  }

  it('refused: shows permissionDenied on launch, never links or starts the background link', async () => {
    const { controller, createTransport, background } = permissionPhone('denied');
    await controller.init();
    expect(controller.getSnapshot()).toEqual(
      expect.objectContaining({ link: 'permissionDenied', pairedRadio: REMEMBERED_RADIO }),
    );
    expect(createTransport).not.toHaveBeenCalled();
    expect(background.running).toBe(false);
    await controller.dispose();
  });

  it('iOS not asked yet: shows permissionNeeded and never starts Bluetooth (no system prompt)', async () => {
    const { controller, createTransport } = permissionPhone('ask');
    await controller.init();
    expect(controller.getSnapshot().link).toBe('permissionNeeded');
    expect(createTransport).not.toHaveBeenCalled();
    await controller.dispose();
  });

  it('links by itself when the app comes back allowed (from Settings)', async () => {
    const { controller, away, permission, radio } = permissionPhone('denied');
    await controller.init();

    away.set(true);
    permission.access = 'granted';
    away.set(false);

    await until(controller, (s) => s.link === 'ready');
    expect(radio.handshakes).toBe(1);
    await controller.dispose();
  });

  it('stays waiting on return while still refused, and reconnect checks again', async () => {
    const { controller, away, createTransport } = permissionPhone('denied');
    await controller.init();
    away.set(true);
    away.set(false);
    await controller.reconnect();
    expect(controller.getSnapshot().link).toBe('permissionDenied');
    expect(createTransport).not.toHaveBeenCalled();
    await controller.dispose();
  });

  it('a link that starts retrying after Bluetooth is taken back stops and shows why', async () => {
    const { controller, radio, permission, background } = permissionPhone('granted');
    let reconnecting = () => {};
    Object.assign(radio, {
      onReconnecting: (cb: () => void) => ((reconnecting = cb), () => {}),
    });
    await controller.init();
    await until(controller, (s) => s.link === 'ready');

    permission.access = 'denied';
    radio.dropLink();
    reconnecting();

    await until(controller, (s) => s.link === 'permissionDenied');
    expect(controller.client).toBeNull();
    expect(background.running).toBe(false);
    await controller.dispose();
  });

  it('Allow Bluetooth: the app asks, then the remembered radio links; a refusal stays put', async () => {
    const answer = { allow: false };
    const phone = permissionPhone('ask', async () => {
      if (answer.allow) phone.permission.access = 'granted';
      return answer.allow;
    });
    await phone.controller.init();

    await phone.controller.allowBluetooth();
    expect(phone.controller.getSnapshot().link).toBe('permissionNeeded');
    expect(phone.createTransport).not.toHaveBeenCalled();

    answer.allow = true;
    await phone.controller.allowBluetooth();
    await until(phone.controller, (s) => s.link === 'ready');
    await phone.controller.dispose();
  });
});
