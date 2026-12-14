import { MESHTASTIC_BLE } from '@huntclub/mesh';

import {
  BLE_RADIO_ID as ID,
  bleTransport as setup,
  bleTransportHooks,
  flushBle as flush,
} from '../../test-utils/bleTransport';
import { fakeBle } from '../../test-utils/fakeBleManager';
import { asPhone } from '../../test-utils/platform';
import { BleTransport } from '../BleTransport';

jest.mock(
  'react-native-ble-manager',
  () => jest.requireActual('../../test-utils/fakeBleManager').fakeBleManagerModule,
);

bleTransportHooks();

describe('BleTransport link setup', () => {
  it('connects, requests MTU 512 on Android, subscribes to fromNum and drains', async () => {
    fakeBle.fromRadio = [[1], [2, 2]];
    const { transport, received, statuses } = setup();

    await transport.connect();
    await flush();

    expect(fakeBle.calls).toEqual([
      'start',
      `connect ${ID}`,
      `requestMTU ${MESHTASTIC_BLE.preferredMtu}`,
      `retrieveServices ${MESHTASTIC_BLE.serviceUuid}`,
      `startNotification ${MESHTASTIC_BLE.fromNumUuid}`,
    ]);
    expect(transport.negotiatedMtu).toBe(512);
    expect(statuses).toEqual(['connecting', 'connected']);
    expect(received).toEqual([[1], [2, 2]]);
  });

  it('does not request an MTU on iOS (iOS negotiates by itself)', async () => {
    const { transport } = setup({ platform: 'ios' });
    await transport.connect();
    expect(fakeBle.calls.some((c) => c.startsWith('requestMTU'))).toBe(false);
  });

  it.each([
    ['android', true],
    ['ios', false],
  ] as const)(
    '%s, platform not given: takes the phone’s, MTU 512 only on Android',
    async (os, mtu) => {
      asPhone(os);
      const transport = new BleTransport({ peripheralId: ID });
      await transport.connect();
      expect(fakeBle.calls.includes(`requestMTU ${MESHTASTIC_BLE.preferredMtu}`)).toBe(mtu);
      expect(transport.negotiatedMtu).toBe(mtu ? 512 : undefined);
    },
  );

  it('starts react-native-ble-manager only once', async () => {
    const { transport } = setup();
    await transport.connect();
    await transport.disconnect();
    await transport.connect();
    expect(fakeBle.calls.filter((c) => c === 'start')).toHaveLength(1);
  });
});

describe('BleTransport fromRadio drain loop', () => {
  it('drains until an empty read on every fromNum notify', async () => {
    const { transport, received } = setup();
    await transport.connect();
    await flush();
    const readsBefore = fakeBle.readCount;

    fakeBle.fromRadio = [[7], [8], [9]];
    fakeBle.notifyFromNum(ID);
    await flush();

    expect(received).toEqual([[7], [8], [9]]);
    // Three packets plus the empty read that ends the drain.
    expect(fakeBle.readCount - readsBefore).toBe(4);
  });

  it('drains again when a notify arrives while draining', async () => {
    const { transport, received } = setup();
    await transport.connect();
    await flush();

    fakeBle.fromRadio = [[1]];
    fakeBle.notifyFromNum(ID);
    // Arrives mid-drain: must not start a second, overlapping read loop.
    fakeBle.fromRadio.push([2]);
    fakeBle.notifyFromNum(ID);
    await flush();
    fakeBle.fromRadio.push([3]);
    fakeBle.notifyFromNum(ID);
    await flush();

    expect(received).toEqual([[1], [2], [3]]);
  });

  it('reads what the radio signalled while a read was failing', async () => {
    const { transport, received } = setup();
    await transport.connect();
    await flush();

    fakeBle.readError = 'Error reading, status=133';
    fakeBle.notifyFromNum(ID); // This drain's read fails...
    fakeBle.fromRadio = [[5]];
    fakeBle.notifyFromNum(ID); // ...while the radio signals a packet.
    await flush();

    expect(received).toEqual([[5]]);
  });
});

describe('BleTransport fromRadio drain loop', () => {
  it('ignores notifies from other radios and other characteristics', async () => {
    const { transport } = setup();
    await transport.connect();
    await flush();
    const reads = fakeBle.readCount;

    fakeBle.notifyFromNum('11:22:33:44:55:66');
    fakeBle.notifyFromNum(ID, MESHTASTIC_BLE.logRadioUuid);
    await flush();

    expect(fakeBle.readCount).toBe(reads);
  });
});

describe('BleTransport writes', () => {
  it('writes one ToRadio per write, with response, without splitting', async () => {
    const { transport } = setup();
    await transport.connect();
    const bytes = Uint8Array.from({ length: 300 }, (_, i) => i & 0xff);

    await transport.write(bytes);

    expect(fakeBle.writes).toEqual([
      {
        peripheralId: ID,
        characteristic: MESHTASTIC_BLE.toRadioUuid,
        data: Array.from(bytes),
        maxByteSize: MESHTASTIC_BLE.maxToFromRadioSize,
      },
    ]);
  });

  it('drains after a write', async () => {
    const { transport, received } = setup();
    await transport.connect();
    await flush();
    fakeBle.fromRadio = [[42]];

    await transport.write(Uint8Array.of(1));
    await flush();

    expect(received).toEqual([[42]]);
  });
});

describe('BleTransport writes', () => {
  it.each(['android', 'ios'] as const)(
    '%s: drops and reconnects a link whose writes keep failing while it says it is up',
    async (platform) => {
      const { transport, statuses, reconnects } = setup({
        platform,
        initialBackoffMs: 1000,
        writeFailureThreshold: 3,
      });
      await transport.connect();
      fakeBle.writeErrors = ['Error writing, status=133', 'Error writing, status=133'];
      await expect(transport.write(Uint8Array.of(1))).rejects.toMatch(/133/);
      await expect(transport.write(Uint8Array.of(2))).rejects.toMatch(/133/);
      // A write that goes through starts the count over.
      await transport.write(Uint8Array.of(3));
      fakeBle.writeErrors = Array(3).fill('Error writing, status=133');
      for (const b of [4, 5]) await expect(transport.write(Uint8Array.of(b))).rejects.toBeTruthy();
      expect(statuses.at(-1)).toBe('connected');

      await expect(transport.write(Uint8Array.of(6))).rejects.toBeTruthy();
      expect(statuses.at(-1)).toBe('disconnected');
      expect(fakeBle.calls).toContain(`disconnect ${ID}`);
      expect(reconnects).toEqual([1000]);
      await jest.advanceTimersByTimeAsync(1000);
      expect(statuses.at(-1)).toBe('connected');
      await transport.write(Uint8Array.of(7));
      expect(fakeBle.writes.map((w) => w.data)).toEqual([[3], [7]]);
    },
  );

  it('refuses to write while disconnected', async () => {
    const { transport } = setup();
    await expect(transport.write(Uint8Array.of(1))).rejects.toThrow(/not connected/);
  });
});
