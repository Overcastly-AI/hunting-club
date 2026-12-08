import { LocationManager, type GeolocationPosition } from '@maplibre/maplibre-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { LatLon } from '@huntclub/mesh';
import {
  ensureLocationPermission,
  isFix,
  isLocationAllowed,
  toLatLon,
} from '../permissions/location';
import { recordFix } from './lastKnownPlace';

/**
 * Your position on this phone, for "center on me". `locate` asks for permission on first use.
 * With `watchIfAllowed` (the Map tab) it also starts following you as it mounts, but only when
 * location is already allowed: it never asks then, so your dot, scent cone and sunrise and sunset
 * show with no tap. It stays on this phone (not the mesh): sharing still needs a check-in. Each
 * fix also becomes the phone's last place (lastKnownPlace), where every map opens next time.
 */
export function useYourLocation({ watchIfAllowed = false }: { watchIfAllowed?: boolean } = {}) {
  const [position, setPosition] = useState<LatLon | null>(null);
  const listening = useRef(false);
  const listener = useCallback((p: GeolocationPosition) => {
    if (!isFix(p)) return;
    const at = toLatLon(p);
    setPosition(at);
    recordFix(at);
  }, []);
  const watch = useCallback(() => {
    if (listening.current) return;
    LocationManager.addListener(listener);
    listening.current = true;
  }, [listener]);

  useEffect(() => {
    let mounted = true;
    if (watchIfAllowed)
      void isLocationAllowed().then((allowed) => {
        if (allowed && mounted) watch();
      });
    return () => {
      mounted = false;
      if (listening.current) LocationManager.removeListener(listener);
      listening.current = false;
    };
  }, [watchIfAllowed, watch, listener]);

  /** Returns your position, asking for permission first if needed; null if unavailable. */
  const locate = useCallback(async (): Promise<LatLon | null> => {
    const current = await ensureLocationPermission();
    if (current) {
      setPosition(current);
      recordFix(current);
      watch();
    }
    return current;
  }, [watch]);

  return { position, locate };
}
