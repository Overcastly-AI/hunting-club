import { useCallback, useEffect, useRef, useState } from 'react';

import { ensureBluetoothPermission, type BluetoothReadiness } from '../../permissions/bluetooth';
import type { RadioContextValue } from '../RadioProvider';
import { scanForRadios, type FoundRadio } from '../scan';

/**
 * Pair a radio's state: Bluetooth asked for and ready (or why not), the radios found nearest first
 * while scanning, the one being connected and whether that failed. The scan stops on unmount.
 */
export function usePairRadio(pair: RadioContextValue['pair']) {
  const [found, setFound] = useState<FoundRadio[]>([]);
  const [scanning, setScanning] = useState(false);
  const [connectingId, setConnectingId] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [readiness, setReadiness] = useState<BluetoothReadiness | null>(null);
  const stopScan = useRef<(() => void) | null>(null);

  useEffect(() => () => stopScan.current?.(), []);

  const findRadios = useCallback(async () => {
    setFailed(false);
    const state = await ensureBluetoothPermission();
    setReadiness(state);
    if (state !== 'granted') return;
    stopScan.current?.();
    setFound([]);
    setScanning(true);
    try {
      stopScan.current = await scanForRadios({
        onFound: (radio) =>
          setFound((list) =>
            [...list.filter((r) => r.id !== radio.id), radio].sort((a, b) => b.rssi - a.rssi),
          ),
        onDone: () => setScanning(false),
      });
    } catch {
      setScanning(false);
    }
  }, []);

  const connect = useCallback(
    async (radio: FoundRadio) => {
      stopScan.current?.();
      setFailed(false);
      setConnectingId(radio.id);
      try {
        await pair(radio);
        setFound([]);
      } catch {
        setFailed(true);
      } finally {
        setConnectingId(null);
      }
    },
    [pair],
  );

  return { found, scanning, connectingId, failed, readiness, findRadios, connect };
}
