// Characterization tests (docs/QUALITY_BAR.md section 8): what BleTransport does today on the edges
// of a link (repeated connects, failing setup steps, disconnect() or Bluetooth off mid-attempt).
import { MESHTASTIC_BLE } from '@huntclub/mesh';
import { BleState } from 'react-native-ble-manager';

import { BLE_RADIO_ID as ID, bleTransport, flushBle } from '../../test-utils/bleTransport';
import { fakeBle, resetFakeBle } from '../../test-utils/fakeBleManager';
import { resetBleStartedForTests } from '../bleManager';
import { CONNECT_CANCELLED } from '../bleTransportOptions';

jest.mock(
  'react-native-ble-manager',
  () => jest.requireActual('../../test-utils/fakeBleManager').fakeBleManagerModule,
);

beforeEach(() => {
  jest.useFakeTimers();
  resetFakeBle();
  resetBleStartedForTests();
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const connects = () => fakeBle.calls.filter((c) => c.startsWith('connect'));

describe('BleTransport connect()', () => {
  it('does nothing more while the link is up', async () => {
    const { transport, statuses } = bleTransport();
    await transport.connect();
    await transport.connect();
    expect(connects()).toHaveLength(1);
    expect(statuses).toEqual(['connecting', 'connected']);
  });

  it('does nothing more while an attempt is in flight; both calls settle when it does', async () => {
    const release = fakeBle.hold('connect');
    const { transport } = bleTransport();
    const first = transport.connect();
    await flushBle();
    const second = transport.connect();
    await expect(second).resolves.toBeUndefined();
    expect(transport.linkStatus).toBe('connecting');
    release();
    await first;
    expect(connects()).toHaveLength(1);
    expect(transport.linkStatus).toBe('connected');
  });
});

describe('BleTransport connect() when a setup step fails', () => {
  it('links even when the Bluetooth state cannot be read', async () => {
    fakeBle.failNext.checkState = 'checkState failed';
    const { transport } = bleTransport();
    await transport.connect();
    expect(transport.linkStatus).toBe('connected');
  });

  it('links with no negotiated MTU when Android refuses the MTU request', async () => {
    fakeBle.failNext.requestMTU = 'MTU refused';
    const { transport } = bleTransport();
    await transport.connect();
    expect(transport.linkStatus).toBe('connected');
    expect(transport.negotiatedMtu).toBeUndefined();
  });

  it('links after a GATT 133 even when refreshing the GATT cache fails', async () => {
    const { transport } = bleTransport({ initialBackoffMs: 1000 });
    await transport.connect();
    fakeBle.failNext.refreshCache = 'refresh failed';
    fakeBle.dropLink(ID, { status: 133 });
    await jest.advanceTimersByTimeAsync(1000);
    expect(fakeBle.calls).toContain(`refreshCache ${ID}`);
    expect(transport.linkStatus).toBe('connected');
  });
});

describe('BleTransport connect() again during the backoff', () => {
  it('a second connect() during the backoff links at once and keeps one set of listeners', async () => {
    const { transport, reconnects } = bleTransport({ initialBackoffMs: 30_000 });
    await transport.connect();
    await flushBle();
    fakeBle.dropLink(ID);
    expect(reconnects).toEqual([30_000]);

    await transport.connect();
    await flushBle();
    expect(transport.linkStatus).toBe('connected');
    const reads = fakeBle.readCount;
    fakeBle.notifyFromNum(ID);
    await flushBle();
    // One drain (one empty read), not one per connect().
    expect(fakeBle.readCount - reads).toBe(1);
    // The backoff timer still runs out, and finds the link up: nothing more is tried.
    await jest.advanceTimersByTimeAsync(30_000);
    expect(connects()).toHaveLength(2);
  });

  it('a failing second connect() during the backoff (remembered radio) adds no second timer', async () => {
    const { transport, reconnects } = bleTransport({
      retryFirstConnect: true,
      initialBackoffMs: 30_000,
    });
    await transport.connect();
    fakeBle.dropLink(ID);
    fakeBle.connectErrors = ['Connection error'];

    await expect(transport.connect()).rejects.toBe('Connection error');
    expect(reconnects).toEqual([30_000]);
    await jest.advanceTimersByTimeAsync(30_000);
    expect(transport.linkStatus).toBe('connected');
  });
});

describe('BleTransport disconnect()', () => {
  it('stops fromNum notifications and disconnects a link that is up', async () => {
    const { transport, statuses } = bleTransport();
    await transport.connect();
    fakeBle.calls = [];
    await transport.disconnect();
    expect(fakeBle.calls).toEqual([
      `stopNotification ${MESHTASTIC_BLE.fromNumUuid}`,
      `disconnect ${ID}`,
    ]);
    expect(statuses.at(-1)).toBe('disconnected');
  });

  it('only disconnects when the link was never up, with no status change', async () => {
    const { transport, statuses } = bleTransport();
    await transport.disconnect();
    expect(fakeBle.calls).toEqual([`disconnect ${ID}`]);
    expect(statuses).toEqual([]);
  });

  it('ends disconnected even when the radio refuses to stop notifying or to disconnect', async () => {
    const { transport } = bleTransport();
    await transport.connect();
    fakeBle.failNext.stopNotification = 'stop failed';
    fakeBle.failNext.disconnect = 'disconnect failed';
    await expect(transport.disconnect()).resolves.toBeUndefined();
    expect(transport.linkStatus).toBe('disconnected');
  });
});

describe('BleTransport disconnect() mid-attempt', () => {
  it('during the connect: connect() rejects as cancelled, and notifications never start', async () => {
    const release = fakeBle.hold('connect');
    const { transport, statuses } = bleTransport();
    const connecting = transport.connect();
    await flushBle();
    await transport.disconnect();
    release();
    // No caller takes a cancelled connect for a link.
    await expect(connecting).rejects.toThrow(CONNECT_CANCELLED);
    expect(fakeBle.calls.some((c) => c.startsWith('startNotification'))).toBe(false);
    expect(statuses).toEqual(['connecting', 'disconnected']);
  });

  it('while fromNum notifications start: connect() rejects as cancelled and nothing is read', async () => {
    const release = fakeBle.hold('startNotification');
    const { transport, statuses } = bleTransport();
    const connecting = transport.connect();
    await flushBle();
    await transport.disconnect();
    release();
    await expect(connecting).rejects.toThrow(CONNECT_CANCELLED);
    await flushBle();
    expect(fakeBle.readCount).toBe(0);
    expect(statuses).toEqual(['connecting', 'disconnected']);
  });
});

describe('BleTransport and Bluetooth going off mid-attempt', () => {
  it('while reading the Bluetooth state: the attempt is abandoned and the link waits for Bluetooth', async () => {
    const release = fakeBle.hold('checkState');
    const { transport, statuses, reconnects } = bleTransport({
      retryFirstConnect: true,
      initialBackoffMs: 1000,
    });
    const connecting = transport.connect();
    await flushBle();
    fakeBle.setBluetoothState(BleState.Off);
    release();

    await expect(connecting).rejects.toThrow('Bluetooth is off');
    expect(statuses).toEqual(['connecting', 'disconnected']);
    expect(reconnects).toEqual([1000]);
    // The retry comes due while Bluetooth is still off: nothing is tried.
    await jest.advanceTimersByTimeAsync(60_000);
    expect(connects()).toHaveLength(0);

    fakeBle.setBluetoothState(BleState.On);
    await flushBle();
    expect(transport.linkStatus).toBe('connected');
  });

  it('while connecting: a late failure of the abandoned connect is passed on but not counted', async () => {
    const release = fakeBle.hold('connect');
    fakeBle.connectErrors = ['Error connecting, status=133'];
    const { transport, repairs, reconnects } = bleTransport({
      retryFirstConnect: true,
      gatt133Threshold: 1,
      initialBackoffMs: 1000,
    });
    const connecting = transport.connect();
    await flushBle();
    fakeBle.setBluetoothState(BleState.Off);
    release();

    await expect(connecting).rejects.toBe('Error connecting, status=133');
    expect(repairs).toEqual([]);
    expect(reconnects).toEqual([1000]);
  });
});

describe('BleTransport and other Bluetooth states', () => {
  it('with nothing linked or in flight: says nothing and schedules nothing more', async () => {
    const { transport, statuses, reconnects } = bleTransport({ initialBackoffMs: 30_000 });
    await transport.connect();
    fakeBle.dropLink(ID);
    const before = { statuses: [...statuses], reconnects: [...reconnects] };

    fakeBle.setBluetoothState(BleState.Off);
    expect({ statuses, reconnects }).toEqual(before);
  });

  it.each([BleState.Unknown, BleState.Unauthorized, BleState.TurningOn])(
    'Bluetooth reported %s: neither down nor back on, so nothing is retried early',
    async (state) => {
      const { transport } = bleTransport({ initialBackoffMs: 30_000 });
      await transport.connect();
      fakeBle.dropLink(ID);
      fakeBle.setBluetoothState(state);
      await flushBle();
      expect(connects()).toHaveLength(1);
      expect(transport.linkStatus).toBe('disconnected');
    },
  );

  it('Bluetooth back on with a retry that fails: the failure is kept quiet and backed off', async () => {
    const { transport, reconnects } = bleTransport({ initialBackoffMs: 30_000 });
    await transport.connect();
    fakeBle.dropLink(ID);
    fakeBle.connectErrors = ['Connection error'];

    fakeBle.setBluetoothState(BleState.On);
    await flushBle();
    expect(transport.linkStatus).toBe('disconnected');
    expect(reconnects).toEqual([30_000, 30_000]);
  });
});

describe('BleTransport link events', () => {
  it("ignores another radio's disconnect", async () => {
    const { transport, statuses, repairs } = bleTransport();
    await transport.connect();
    fakeBle.dropLink('11:22:33:44:55:66', { domain: 'CBErrorDomain', code: 14 });
    expect(statuses.at(-1)).toBe('connected');
    expect(repairs).toEqual([]);
  });

  it('a write failing as the link drops is not counted toward dropping the link', async () => {
    const { transport, reconnects } = bleTransport({
      writeFailureThreshold: 1,
      initialBackoffMs: 1000,
    });
    await transport.connect();
    fakeBle.writeErrors = ['Device disconnected'];
    const writing = transport.write(Uint8Array.of(1));
    fakeBle.dropLink(ID);
    await expect(writing).rejects.toBe('Device disconnected');
    // One reconnect, the drop's; the write added none.
    expect(reconnects).toEqual([1000]);
  });

  it('drops a stuck link even when the radio refuses the disconnect', async () => {
    const { transport, reconnects } = bleTransport({
      writeFailureThreshold: 1,
      initialBackoffMs: 1000,
    });
    await transport.connect();
    fakeBle.writeErrors = ['Error writing, status=133'];
    fakeBle.failNext.disconnect = 'disconnect failed';
    await expect(transport.write(Uint8Array.of(1))).rejects.toMatch(/133/);
    expect(transport.linkStatus).toBe('disconnected');
    expect(reconnects).toEqual([1000]);
    await jest.advanceTimersByTimeAsync(1000);
    expect(transport.linkStatus).toBe('connected');
  });
});
