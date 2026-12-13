// Characterization tests (docs/QUALITY_BAR.md section 8) pinning what RadioController does today,
// ahead of splitting it: the link state table, what a screen may ask of a link that is not ready,
// and late answers from a session already replaced. A change here is a change of behaviour.
import { STOCK_DEFAULT_CHANNEL, FakeAir, FakeRadio } from '@huntclub/mesh/testing';

import type { BluetoothAccess } from '../../permissions/bluetooth';
import { fakeAway } from '../../test-utils/fakeAway';
import { controllerPhone, untilSnapshot } from '../../test-utils/radioController';
import {
  FOUND_RADIO,
  RADIO_A,
  RADIO_B,
  REMEMBERED_RADIO,
  memoryStore,
} from '../../test-utils/radioFixtures';
import { linkStateFor, waitsOnBluetoothPermission, type RadioLinkState } from '../RadioController';

afterEach(() => jest.restoreAllMocks());

/** A paired phone whose link is ready. */
async function readyPhone(radio = new FakeRadio(RADIO_A)) {
  const phone = controllerPhone(radio);
  await phone.controller.pair(FOUND_RADIO);
  await untilSnapshot(phone.controller, (s) => s.link === 'ready' && s.radio !== null);
  return { ...phone, radio };
}

describe('linkStateFor: what the screens show for each client and transport state', () => {
  it.each([
    ['ready', 'disconnected', false, 'ready'],
    ['ready', 'connecting', true, 'ready'],
    ['configuring', 'connected', false, 'loading'],
    ['configuring', 'connected', true, 'loading'],
    ['disconnected', 'connecting', false, 'connecting'],
    ['disconnected', 'connecting', true, 'reconnecting'],
    ['disconnected', 'disconnected', false, 'disconnected'],
    ['disconnected', 'disconnected', true, 'reconnecting'],
  ] as const)('client %s, transport %s, retrying %s: %s', (client, transport, retrying, link) => {
    expect(linkStateFor(client, transport, retrying)).toBe(link);
  });

  it('waits on the permission only when it was refused or not asked yet', () => {
    const all: RadioLinkState[] = [
      'none',
      'connecting',
      'loading',
      'ready',
      'reconnecting',
      'disconnected',
      'permissionDenied',
      'permissionNeeded',
    ];
    expect(all.filter(waitsOnBluetoothPermission)).toEqual([
      'permissionDenied',
      'permissionNeeded',
    ]);
  });
});

describe('RadioController asked for things with no ready link', () => {
  it('setOwner, signalOf and checkSignal before any radio: refused, unknown, not sent', async () => {
    const { controller } = controllerPhone(new FakeRadio(RADIO_A));
    expect(controller.setOwner({ longName: 'Jake', shortName: 'JK' })).toBe(false);
    expect(controller.signalOf(RADIO_B.nodeNum)).toBeUndefined();
    await expect(controller.checkSignal(RADIO_B.nodeNum)).resolves.toEqual({ status: 'notSent' });
  });

  it('setOwner while the link is still loading: refused, nothing written', async () => {
    const radio = new FakeRadio(RADIO_A);
    const { controller } = controllerPhone(radio);
    // Asked the moment the link shows loading (the FakeRadio's handshake follows at once).
    const answers: boolean[] = [];
    const off = controller.subscribe(() => {
      if (controller.getSnapshot().link === 'loading' && answers.length === 0) {
        answers.push(controller.setOwner({ longName: 'Jake', shortName: 'JK' }));
      }
    });
    await controller.pair(FOUND_RADIO);
    off();
    expect(answers).toEqual([false]);
    await untilSnapshot(controller, (s) => s.link === 'ready');
    expect(radio.user.longName).toBe(RADIO_A.longName);
    await controller.dispose();
  });
});

describe('RadioController setOwner and signalOf on a ready link', () => {
  it('setOwner when ready: shown at once, then written to the radio', async () => {
    const { controller, radio } = await readyPhone();
    expect(controller.setOwner({ longName: 'Jake Miller', shortName: 'JM' })).toBe(true);
    expect(controller.getSnapshot().radio).toEqual(
      expect.objectContaining({ longName: 'Jake Miller', shortName: 'JM' }),
    );
    await untilSnapshot(controller, () => radio.user.longName === 'Jake Miller');
    expect(radio.user.shortName).toBe('JM');
    await controller.dispose();
  });

  it("signalOf never answers for our own radio, and reads another's record by unsigned node", async () => {
    const a = new FakeRadio(RADIO_A);
    const b = new FakeRadio(RADIO_B);
    new FakeAir().attach(a, b);
    const { controller } = await readyPhone(a);
    const other = controllerPhone(b, memoryStore(), 2);
    await other.controller.pair({ ...FOUND_RADIO, id: 'B' });
    await untilSnapshot(other.controller, (s) => s.link === 'ready');
    await untilSnapshot(controller, () => controller.client!.nodes.has(RADIO_B.nodeNum));

    expect(controller.signalOf(RADIO_A.nodeNum)).toBeUndefined();
    // A node number read as a signed 32-bit int finds the same record.
    expect(controller.signalOf(RADIO_B.nodeNum | 0)).toBe(
      controller.client!.nodes.get(RADIO_B.nodeNum),
    );
    await controller.dispose();
    await other.controller.dispose();
  });
});

describe('RadioController channels and sessions', () => {
  it('lists every channel in use, an unnamed one by its preset, the primary marked', async () => {
    const radio = new FakeRadio({
      ...RADIO_A,
      channels: [STOCK_DEFAULT_CHANNEL, { ...STOCK_DEFAULT_CHANNEL, name: 'Party' }],
    });
    const { controller } = await readyPhone(radio);
    expect(controller.getSnapshot().channels).toEqual([
      { index: 0, name: 'LongFast', primary: true },
      { index: 1, name: 'Party', primary: false },
    ]);
    await controller.dispose();
  });

  it('forgets the radio even when its client fails to close', async () => {
    const { controller, store } = await readyPhone();
    jest.spyOn(controller.client!, 'close').mockRejectedValue(new Error('close failed'));
    await expect(controller.forget()).resolves.toBeUndefined();
    expect(store.value).toBeNull();
    expect(controller.getSnapshot().link).toBe('none');
  });
});

describe('RadioController sessions that fail', () => {
  it('on launch, a remembered radio that fails its first connect: init settles, still connecting', async () => {
    const radio = new FakeRadio(RADIO_A);
    jest.spyOn(radio, 'connect').mockRejectedValueOnce(new Error('out of range'));
    const { controller, background } = controllerPhone(radio, memoryStore(REMEMBERED_RADIO));
    await expect(controller.init()).resolves.toBeUndefined();
    // The transport keeps trying (retryFirstConnect): the session stays, and so does the service.
    // A transport that says nothing more (no reconnecting event) shows as disconnected.
    expect(controller.getSnapshot().link).toBe('disconnected');
    expect(controller.client).not.toBeNull();
    expect(background.running).toBe(true);
    await controller.dispose();
  });

  it('a failed pair that answers after another pair began leaves the new session alone', async () => {
    const slow = new FakeRadio(RADIO_A);
    let fail = (_: Error) => undefined as void;
    jest.spyOn(slow, 'connect').mockReturnValueOnce(
      new Promise<void>((_, reject) => {
        fail = reject;
      }),
    );
    const fresh = new FakeRadio(RADIO_B);
    const radios = [slow, fresh];
    const { controller, store } = controllerPhone(slow, memoryStore(), 1, {
      createTransport: () => radios.shift()!,
    });

    const first = controller.pair(FOUND_RADIO);
    await controller.pair({ ...FOUND_RADIO, id: 'B', name: 'Sam radio' });
    fail(new Error('Wrong PIN'));
    await expect(first).rejects.toThrow('Wrong PIN');

    const s = await untilSnapshot(controller, (x) => x.link === 'ready');
    expect(s.radio?.nodeNum).toBe(RADIO_B.nodeNum);
    expect(store.value?.peripheralId).toBe('B');
    await controller.dispose();
  });
});

describe('RadioController and a Bluetooth permission check', () => {
  it('a check that fails counts as allowed: the remembered radio links', async () => {
    const { controller } = controllerPhone(
      new FakeRadio(RADIO_A),
      memoryStore(REMEMBERED_RADIO),
      1,
      {
        bluetoothAccess: () => Promise.reject(new Error('module missing')),
      },
    );
    await controller.init();
    await untilSnapshot(controller, (s) => s.link === 'ready');
    await controller.dispose();
  });

  it('a refusal heard for a session already replaced does not end the new one', async () => {
    const radio = new FakeRadio(RADIO_A);
    let reconnecting = () => undefined as void;
    Object.assign(radio, {
      onReconnecting: (cb: () => void) => ((reconnecting = cb), () => undefined),
    });
    const answers: ((access: BluetoothAccess) => void)[] = [];
    const { controller } = controllerPhone(radio, memoryStore(), 1, {
      bluetoothAccess: () => new Promise((resolve) => answers.push(resolve)),
    });
    await controller.pair(FOUND_RADIO);
    await untilSnapshot(controller, (s) => s.link === 'ready');

    reconnecting(); // asks for a check of this session's permission...
    await controller.pair(FOUND_RADIO); // ...which is replaced before the answer
    answers.shift()!('denied');
    // Let the late answer land before looking (a disposed controller ignores it anyway).
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(controller.getSnapshot().link).toBe('ready');
    expect(controller.client).not.toBeNull();
    await controller.dispose();
  });
});

describe('RadioController back on screen', () => {
  it('coming back on screen retries only a link that waits on the permission', async () => {
    const away = fakeAway(false);
    const createTransport = jest.fn(() => new FakeRadio(RADIO_A));
    const { controller } = controllerPhone(
      new FakeRadio(RADIO_A),
      memoryStore(REMEMBERED_RADIO),
      1,
      {
        createTransport,
        away,
      },
    );
    await controller.init();
    await untilSnapshot(controller, (s) => s.link === 'ready');
    away.set(true);
    away.set(false);
    expect(createTransport).toHaveBeenCalledTimes(1);
    await controller.dispose();
  });
});

describe('RadioController back on screen, link not made', () => {
  it('coming back on screen when the link cannot be made: stays waiting, quietly', async () => {
    const away = fakeAway(false);
    const permission = { access: 'denied' as BluetoothAccess };
    const createTransport = jest.fn((): FakeRadio => {
      throw new Error('no Bluetooth module');
    });
    const { controller, background } = controllerPhone(
      new FakeRadio(RADIO_A),
      memoryStore(REMEMBERED_RADIO),
      1,
      { createTransport, away, bluetoothAccess: async () => permission.access },
    );
    await controller.init();
    permission.access = 'granted';
    away.set(true);
    away.set(false);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(createTransport).toHaveBeenCalledTimes(1);
    expect(controller.getSnapshot().link).toBe('permissionDenied');
    // Pinned as it is: the background link was started for the try, and is left running.
    expect(background.running).toBe(true);
    await controller.dispose();
  });

  it('coming back on screen with no radio paired tries nothing', async () => {
    const away = fakeAway(false);
    const createTransport = jest.fn(() => new FakeRadio(RADIO_A));
    const { controller } = controllerPhone(new FakeRadio(RADIO_A), memoryStore(), 1, {
      createTransport,
      away,
      bluetoothAccess: async () => 'denied',
    });
    await controller.init();
    away.set(true);
    away.set(false);
    expect(createTransport).not.toHaveBeenCalled();
    expect(controller.getSnapshot().link).toBe('none');
  });
});
