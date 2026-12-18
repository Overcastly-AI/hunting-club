import { useCallback, useEffect, useRef, useState } from 'react';

import { haptic } from '../../feedback/haptics';
import { ensureBluetoothPermission, type BluetoothReadiness } from '../../permissions/bluetooth';
import { RadioNotSavedError } from '../radioLink';
import type { RadioContextValue } from '../RadioProvider';
import { scanForRadios, type FoundRadio } from '../scan';

/** Why the last connect failed: the link itself (PIN, range) or saving the radio on the phone. */
export type PairFailure = 'connect' | 'notSaved';

/** The radios found with `radio` heard (again), nearest first. */
const withRadio = (list: readonly FoundRadio[], radio: FoundRadio) =>
  [...list.filter((r) => r.id !== radio.id), radio].sort((a, b) => b.rssi - a.rssi);

/**
 * Pair a radio's state: Bluetooth asked for and ready (or why not), the radios found nearest first
 * while scanning, the one being connected and whether that failed. The scan stops on unmount.
 */
export function usePairRadio(pair: RadioContextValue['pair']) {
  const [found, setFound] = useState<FoundRadio[]>([]);
  const [scanning, setScanning] = useState(false);
  const [connectingId, setConnectingId] = useState<string | null>(null);
  const [failed, setFailed] = useState<PairFailure | null>(null);
  const [readiness, setReadiness] = useState<BluetoothReadiness | null>(null);
  const stopScan = useRef<(() => void) | null>(null);

  useEffect(() => () => stopScan.current?.(), []);

  const findRadios = useCallback(async () => {
    setFailed(null);
    const state = await ensureBluetoothPermission();
    setReadiness(state);
    if (state !== 'granted') return;
    stopScan.current?.();
    setFound([]);
    setScanning(true);
    try {
      stopScan.current = await scanForRadios({
        onFound: (radio) => setFound((list) => withRadio(list, radio)),
        onDone: () => setScanning(false),
      });
    } catch {
      setScanning(false);
    }
  }, []);

  const connect = useCallback(
    async (radio: FoundRadio) => {
      stopScan.current?.();
      setFailed(null);
      setConnectingId(radio.id);
      try {
        await pair(radio);
        setFound([]);
        haptic('radioLinked'); // Linked: a success the hand feels, on iOS and Android alike.
      } catch (error) {
        setFailed(error instanceof RadioNotSavedError ? 'notSaved' : 'connect');
      } finally {
        setConnectingId(null);
      }
    },
    [pair],
  );

  return { found, scanning, connectingId, failed, readiness, findRadios, connect };
}
