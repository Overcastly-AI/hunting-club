// BleTransport when the link drops: reconnecting, pairing problems and a handshake that fails.
import { BleState } from 'react-native-ble-manager';

import {
  BLE_RADIO_ID as ID,
  bleTransport as setup,
  bleTransportHooks,
  flushBle as flush,
} from '../../test-utils/bleTransport';
import { fakeBle } from '../../test-utils/fakeBleManager';

jest.mock(
  'react-native-ble-manager',
  () => jest.requireActual('../../test-utils/fakeBleManager').fakeBleManagerModule,
);

bleTransportHooks();

describe('BleTransport reconnect', () => {
  it('reconnects with exponential backoff after the link drops', async () => {
    const { transport, statuses, reconnects } = setup({
      initialBackoffMs: 1000,
      maxBackoffMs: 4000,
    });
    await transport.connect();
    fakeBle.connectErrors = ['Device disconnected', 'Device disconnected', 'Device disconnected'];

    fakeBle.dropLink(ID);
    expect(statuses.at(-1)).toBe('disconnected');

    await jest.advanceTimersByTimeAsync(1000); // attempt 1 fails
    await jest.advanceTimersByTimeAsync(2000); // attempt 2 fails
    await jest.advanceTimersByTimeAsync(4000); // attempt 3 fails
    await jest.advanceTimersByTimeAsync(4000); // attempt 4 succeeds (capped delay)

    expect(reconnects).toEqual([1000, 2000, 4000, 4000]);
    expect(statuses.at(-1)).toBe('connected');
    expect(fakeBle.calls.filter((c) => c.startsWith('connect'))).toHaveLength(5);
  });

  it('starts the backoff over after a successful reconnect', async () => {
    const { transport, reconnects } = setup({ initialBackoffMs: 1000 });
    await transport.connect();

    fakeBle.dropLink(ID);
    await jest.advanceTimersByTimeAsync(1000);
    fakeBle.dropLink(ID);
    await jest.advanceTimersByTimeAsync(1000);

    expect(reconnects).toEqual([1000, 1000]);
  });

  it('stops reconnecting after disconnect()', async () => {
    const { transport, statuses } = setup({ initialBackoffMs: 1000 });
    await transport.connect();
    fakeBle.dropLink(ID);

    await transport.disconnect();
    await jest.advanceTimersByTimeAsync(60_000);

    expect(fakeBle.calls.filter((c) => c.startsWith('connect'))).toHaveLength(1);
    expect(statuses.at(-1)).toBe('disconnected');
  });
});

describe('BleTransport reconnect', () => {
  it('does not retry a failed first connect when pairing a new radio', async () => {
    fakeBle.connectErrors = ['Connection error'];
    const { transport, reconnects } = setup();

    await expect(transport.connect()).rejects.toBe('Connection error');
    await jest.advanceTimersByTimeAsync(60_000);

    expect(reconnects).toEqual([]);
    expect(transport.linkStatus).toBe('disconnected');
  });

  it('keeps retrying a remembered radio that is off or out of range', async () => {
    fakeBle.connectErrors = ['Connection error'];
    const { transport, reconnects } = setup({ retryFirstConnect: true, initialBackoffMs: 500 });

    await expect(transport.connect()).rejects.toBe('Connection error');
    await jest.advanceTimersByTimeAsync(500);

    expect(reconnects).toEqual([500]);
    expect(transport.linkStatus).toBe('connected');
  });
});

describe('BleTransport reconnect', () => {
  describe.each(['android', 'ios'] as const)('%s: Bluetooth switched off and on', (platform) => {
    it('links again when the link was up', async () => {
      const { transport, statuses } = setup({ platform, initialBackoffMs: 30_000 });
      await transport.connect();

      fakeBle.connected.delete(ID);
      fakeBle.setBluetoothState(BleState.Off);
      expect(statuses.at(-1)).toBe('disconnected');
      fakeBle.setBluetoothState(BleState.On);
      await flush();

      expect(transport.linkStatus).toBe('connected');
    });

    it('links again when a connect was waiting on the radio (iOS never answers it)', async () => {
      const { transport } = setup({ platform, initialBackoffMs: 1000 });
      await transport.connect();
      fakeBle.holdConnect = true;
      fakeBle.dropLink(ID); // Out of range.
      await jest.advanceTimersByTimeAsync(1000); // A connect is pending.

      fakeBle.setBluetoothState(BleState.Off);
      fakeBle.holdConnect = false;
      fakeBle.setBluetoothState(BleState.On);
      await flush();

      expect(transport.linkStatus).toBe('connected');
    });

    it('waits for Bluetooth when it is off as a link starts', async () => {
      fakeBle.state = BleState.Off;
      fakeBle.holdConnect = true; // What iOS does with a connect asked for while off.
      const { transport } = setup({ platform, retryFirstConnect: true, initialBackoffMs: 1000 });

      await expect(transport.connect()).rejects.toThrow(/Bluetooth is off/);
      await jest.advanceTimersByTimeAsync(60_000);
      expect(fakeBle.calls.some((c) => c.startsWith('connect'))).toBe(false);

      fakeBle.holdConnect = false;
      fakeBle.setBluetoothState(BleState.On);
      await flush();
      expect(transport.linkStatus).toBe('connected');
    });
  });
});

describe('BleTransport reconnect', () => {
  it('retries at once when Bluetooth is switched back on', async () => {
    const { transport } = setup({ initialBackoffMs: 30_000 });
    await transport.connect();
    fakeBle.connectErrors = ['Bluetooth off'];
    fakeBle.dropLink(ID);
    await jest.advanceTimersByTimeAsync(30_000); // fails, next retry in 60 s

    fakeBle.setBluetoothState('on');
    await flush();

    expect(transport.linkStatus).toBe('connected');
  });
});

describe('BleTransport pairing problems', () => {
  it('refreshes the GATT cache after status 133 and suggests re-pairing after repeated 133s', async () => {
    const { transport, repairs } = setup({ initialBackoffMs: 1000, gatt133Threshold: 3 });
    await transport.connect();
    fakeBle.connectErrors = ['Device disconnected', 'Device disconnected'];

    fakeBle.dropLink(ID, { status: 133 }); // 133 #1
    await jest.advanceTimersByTimeAsync(1000);
    expect(fakeBle.calls).toContain(`refreshCache ${ID}`);
    expect(repairs).toEqual([]);

    // The retries fail with 133 too.
    fakeBle.disconnectEvent.emit({ peripheral: ID, status: 133 }); // #2
    fakeBle.disconnectEvent.emit({ peripheral: ID, status: 133 }); // #3
    expect(repairs).toEqual(['gatt133']);
  });

  it('does not refresh the GATT cache on iOS', async () => {
    const { transport } = setup({ platform: 'ios', initialBackoffMs: 1000 });
    await transport.connect();
    fakeBle.dropLink(ID, { status: 133 });
    await jest.advanceTimersByTimeAsync(1000);
    expect(fakeBle.calls.some((c) => c.startsWith('refreshCache'))).toBe(false);
  });

  it('asks for re-pairing when a read fails for lack of authentication', async () => {
    const { transport, repairs } = setup();
    await transport.connect();
    await flush();
    fakeBle.readError = 'Error reading 2c55e69e-4993-11ed-b878-0242ac120002 status=5';

    fakeBle.notifyFromNum(ID);
    await flush();

    expect(repairs).toEqual(['auth']);
  });

  it('asks for re-pairing when iOS reports the radio removed its pairing', async () => {
    const { transport, repairs } = setup({ platform: 'ios' });
    await transport.connect();
    fakeBle.dropLink(ID, { domain: 'CBErrorDomain', code: 14 });
    expect(repairs).toEqual(['auth']);
  });
});

describe('BleTransport handshake failing after the connect', () => {
  // A Meshtastic radio takes one phone at a time: a link left up after a failed handshake keeps
  // the slot, so neither a retry nor another phone could link.
  it.each([
    ['ios', 'retrieveServices'],
    ['android', 'retrieveServices'],
    ['ios', 'startNotification'],
    ['android', 'startNotification'],
  ] as const)('%s, %s fails: the radio is disconnected again', async (platform, step) => {
    const { transport, statuses } = setup({ platform });
    fakeBle.failNext[step] = `${step} failed`;

    await expect(transport.connect()).rejects.toBe(`${step} failed`);

    expect(fakeBle.calls.at(-1)).toBe(`disconnect ${ID}`);
    expect(fakeBle.connected.has(ID)).toBe(false);
    expect(statuses).toEqual(['connecting', 'disconnected']);
  });

  it('a radio that also refuses the disconnect: the handshake failure is what connect() says', async () => {
    const { transport } = setup();
    fakeBle.failNext.retrieveServices = 'retrieveServices failed';
    fakeBle.failNext.disconnect = 'disconnect failed';
    await expect(transport.connect()).rejects.toBe('retrieveServices failed');
    expect(transport.linkStatus).toBe('disconnected');
  });

  it('a remembered radio is disconnected, then retried, and links on the retry', async () => {
    const { transport, reconnects } = setup({ retryFirstConnect: true, initialBackoffMs: 1000 });
    fakeBle.failNext.startNotification = 'startNotification failed';

    await expect(transport.connect()).rejects.toBe('startNotification failed');
    expect(fakeBle.connected.has(ID)).toBe(false);
    expect(reconnects).toEqual([1000]);

    await jest.advanceTimersByTimeAsync(1000);
    expect(transport.linkStatus).toBe('connected');
    expect(fakeBle.connected.has(ID)).toBe(true);
  });

  it('a connect that never got through is not disconnected again', async () => {
    const { transport } = setup();
    fakeBle.connectErrors = ['Connection error'];
    await expect(transport.connect()).rejects.toBe('Connection error');
    expect(fakeBle.calls).not.toContain(`disconnect ${ID}`);
  });
});

describe('BleTransport reconnect: how it connects', () => {
  const AUTOCONNECT = { autoconnect: true };

  it('Android: the first connect is direct; after a drop Android waits for the radio', async () => {
    const { transport, reconnects } = setup({ initialBackoffMs: 1000 });
    await transport.connect();
    const backInRange = fakeBle.hold('connect');
    fakeBle.dropLink(ID); // Out of range.
    await jest.advanceTimersByTimeAsync(1000);

    // One pending autoconnect, no more retries: the radio comes back, with no JS timer due.
    await jest.advanceTimersByTimeAsync(10 * 60_000);
    expect(fakeBle.connectOptions).toEqual([undefined, AUTOCONNECT]);
    expect(reconnects).toEqual([1000]);
    backInRange();
    await flush();
    expect(transport.linkStatus).toBe('connected');
  });

  it('Android: a failed autoconnect falls back to the backoff, still with autoconnect', async () => {
    const { transport, reconnects } = setup({ initialBackoffMs: 1000 });
    await transport.connect();
    fakeBle.connectErrors = ['Connection error'];
    fakeBle.dropLink(ID);
    await jest.advanceTimersByTimeAsync(1000); // Fails.
    await jest.advanceTimersByTimeAsync(2000); // Links.

    expect(reconnects).toEqual([1000, 2000]);
    expect(fakeBle.connectOptions).toEqual([undefined, AUTOCONNECT, AUTOCONNECT]);
    expect(transport.linkStatus).toBe('connected');
  });

  it('Android: a remembered radio that never linked is retried directly', async () => {
    fakeBle.connectErrors = ['Connection error'];
    const { transport } = setup({ retryFirstConnect: true, initialBackoffMs: 500 });
    await expect(transport.connect()).rejects.toBe('Connection error');
    await jest.advanceTimersByTimeAsync(500);
    expect(fakeBle.connectOptions).toEqual([undefined, undefined]);
  });

  it('iOS: unchanged, every connect without options (iOS connects never time out)', async () => {
    const { transport } = setup({ platform: 'ios', initialBackoffMs: 1000 });
    await transport.connect();
    fakeBle.dropLink(ID);
    await jest.advanceTimersByTimeAsync(1000);
    expect(fakeBle.connectOptions).toEqual([undefined, undefined]);
    expect(transport.linkStatus).toBe('connected');
  });
});
