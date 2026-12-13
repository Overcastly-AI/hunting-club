import { MESHTASTIC_BLE } from '@huntclub/mesh';
import { fakeBle, resetFakeBle } from '../../test-utils/fakeBleManager';
import { resetBleStartedForTests } from '../bleManager';
import { scanForRadios, toFoundRadio, type FoundRadio } from '../scan';
import { scanSignalLabel } from '../meshSignal';

jest.mock(
  'react-native-ble-manager',
  () => jest.requireActual('../../test-utils/fakeBleManager').fakeBleManagerModule,
);

beforeEach(() => {
  resetFakeBle();
  resetBleStartedForTests();
});

describe('scanForRadios', () => {
  it('scans only for the Meshtastic service and reports radios by name and signal', async () => {
    fakeBle.scanResults = [
      { id: 'A', rssi: -60, name: 'Meshtastic_1a2b', advertising: { localName: 'Hunter 1a2b' } },
      { id: 'B', rssi: -90, advertising: {} },
    ];
    const found: FoundRadio[] = [];
    const onDone = jest.fn();

    const stop = await scanForRadios({ onFound: (r) => found.push(r), onDone });

    expect(fakeBle.calls).toContain(`scan ${MESHTASTIC_BLE.serviceUuid}`);
    expect(found).toEqual([
      { id: 'A', name: 'Hunter 1a2b', rssi: -60 },
      { id: 'B', name: 'Meshtastic radio', rssi: -90 },
    ]);

    stop();
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(fakeBle.discover.size).toBe(0);
  });

  it('stops a running scan once, and never one that has already ended', async () => {
    const stop = await scanForRadios({ onFound: () => undefined, onDone: () => undefined });
    stop();
    stop();
    expect(fakeBle.calls.filter((call) => call === 'stopScan')).toHaveLength(1);

    fakeBle.calls = [];
    const ended = await scanForRadios({ onFound: () => undefined, onDone: () => undefined });
    fakeBle.stopScanEvent.emit({}); // the scan's own timeout
    ended();
    expect(fakeBle.calls).not.toContain('stopScan');
  });

  it('falls back to the peripheral name', () => {
    expect(toFoundRadio({ id: 'C', rssi: -70, name: 'Heltec', advertising: {} }).name).toBe(
      'Heltec',
    );
  });
});

describe('signal labels', () => {
  it('uses words, not numbers, on the one Strong / OK / Weak scale', () => {
    expect(scanSignalLabel(-55)).toBe('Strong signal');
    expect(scanSignalLabel(-80)).toBe('OK signal');
    expect(scanSignalLabel(-95)).toBe('Weak signal');
  });
});
