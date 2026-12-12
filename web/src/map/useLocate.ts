import { useState } from 'react';
import { LOCATION_ZOOM, type View } from './plan';

/** Whether this browser can find where it is (none in tests or with location turned off). */
export const canLocate = () => typeof navigator !== 'undefined' && 'geolocation' in navigator;

/** Where this browser found it is: the point and how far off it may be, in metres. */
export interface LocationFix {
  lon: number;
  lat: number;
  accuracy: number;
}

/**
 * Asks this browser once where it is (Find me, and Find your land's Use my location): the
 * admin's own location, used on this map only and never sent.
 */
export function useLocate(onLocate: (fix: LocationFix) => void) {
  const [locating, setLocating] = useState<'idle' | 'busy' | 'failed'>('idle');
  const locate = () => {
    setLocating('busy');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating('idle');
        const { longitude: lon, latitude: lat, accuracy } = position.coords;
        onLocate({ lon, lat, accuracy });
      },
      () => setLocating('failed'),
      { maximumAge: 60_000, timeout: 15_000 },
    );
  };
  return { locating, locate };
}

/**
 * Where Find me (or Use my location) last found this browser (`you`): its dot stays on the map.
 * `goToYou` moves the map there; `youFound` asks, then also closes the search that asked.
 */
export function useYouFix(move: (view: View) => void, closeSearch: () => void) {
  const [you, setYou] = useState<LocationFix | null>(null);
  const goToYou = (fix: LocationFix) => {
    setYou(fix);
    move({ lon: fix.lon, lat: fix.lat, zoom: LOCATION_ZOOM });
  };
  const youFound = useLocate((fix) => {
    goToYou(fix);
    closeSearch();
  });
  return { you, goToYou, youFound };
}
