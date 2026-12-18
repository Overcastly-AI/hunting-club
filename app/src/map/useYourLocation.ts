import { LocationManager, type GeolocationPosition } from '@maplibre/maplibre-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { LatLon } from '@huntclub/mesh';
import {
  ensureLocationFix,
  fixAccuracy,
  isFix,
  isLocationAllowed,
  toLatLon,
} from '../permissions/location';
import { appAway, type AwayState } from '../notifications/away';
import { recordFix } from './lastKnownPlace';

/**
 * Following the phone's location updates with `listener`, only while the app is on screen: it
 * stops while the app is away (in the background or the phone locked) and starts again when it
 * comes back (`away`, the app's AppState), on iOS and Android alike, so the phone's location is
 * read only while the app is open and in use. A screen can mount while the app is already away
 * (iOS 'inactive', then 'background' with no change in between), so it starts from `away` as it
 * is, never from "on screen". `follow` starts it (now, or on return); unmounting stops it for good.
 */
function useFollowOnScreen(listener: (p: GeolocationPosition) => void, away: AwayState) {
  // Listening now; whether this screen follows you (on return too); whether the app is on screen.
  const listening = useRef(false);
  const following = useRef(false);
  const onScreen = useRef(!away.isAway());
  const listen = useCallback(() => {
    if (listening.current || !following.current || !onScreen.current) return;
    LocationManager.addListener(listener);
    listening.current = true;
  }, [listener]);
  const stopListening = useCallback(() => {
    if (listening.current) LocationManager.removeListener(listener);
    listening.current = false;
  }, [listener]);
  useEffect(() => {
    // Read again as the subscription starts: the app may have gone away since the first render.
    onScreen.current = !away.isAway();
    const offAway = away.onChange((isAway) => {
      onScreen.current = !isAway;
      if (isAway) stopListening();
      else listen();
    });
    return () => {
      offAway();
      following.current = false;
      stopListening();
    };
  }, [away, listen, stopListening]);
  return useCallback(() => {
    following.current = true;
    listen();
  }, [listen]);
}

/**
 * Your position on this phone, for "center on me", and how far off it may be (`accuracy`). `locate` asks for permission on first use.
 * With `watchIfAllowed` (the Map tab) it also starts following you as it mounts, but only when
 * location is already allowed: it never asks then, so your dot, scent cone and sunrise and sunset
 * show with no tap. It stays on this phone (not the mesh): sharing still needs a check-in. Each
 * fix also becomes the phone's last place (lastKnownPlace), where every map opens next time.
 * Following pauses while the app is away (useFollowOnScreen).
 */
export function useYourLocation({
  watchIfAllowed = false,
  away = appAway,
}: { watchIfAllowed?: boolean; away?: AwayState } = {}) {
  const [position, setPosition] = useState<LatLon | null>(null);
  // How far off the fix may be, metres: your dot's accuracy ring (null: the phone did not say).
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const found = useCallback((p: GeolocationPosition): LatLon => {
    const at = toLatLon(p);
    setPosition(at);
    setAccuracy(fixAccuracy(p));
    recordFix(at);
    return at;
  }, []);
  const listener = useCallback(
    (p: GeolocationPosition) => {
      if (isFix(p)) found(p);
    },
    [found],
  );
  const watch = useFollowOnScreen(listener, away);

  useEffect(() => {
    let mounted = true;
    if (watchIfAllowed)
      void isLocationAllowed().then((allowed) => {
        if (allowed && mounted) watch();
      });
    return () => {
      mounted = false;
    };
  }, [watchIfAllowed, watch]);

  /** Returns your position, asking for permission first if needed; null if unavailable. */
  const locate = useCallback(async (): Promise<LatLon | null> => {
    const fix = await ensureLocationFix();
    if (!fix) return null;
    const at = found(fix);
    watch();
    return at;
  }, [watch, found]);

  return { position, accuracy, locate };
}
