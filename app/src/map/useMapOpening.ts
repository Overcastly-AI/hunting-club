import {
  deviceTimeZone,
  mapOpening,
  regionalView,
  type MapOpening,
  type MapOpeningInput,
} from '@huntclub/shared';

import { useLastKnownPlace } from './lastKnownPlace';

/** The phone's time zone, read once: it only picks the regional default. */
const TIME_ZONE = deviceTimeZone();

/**
 * Where a map opens (the shared `mapOpening`, every map's one rule): the club's ground, else you,
 * else where the phone last was (lastKnownPlace), else the area saved last, else the region of
 * the phone's time zone. Never the whole country. Offline, the same on iOS and Android. A new
 * object each render: a map moves only when its `mapOpeningKey` changes.
 */
export function useMapOpening({
  ground,
  you,
  savedMaps,
  first,
}: Pick<MapOpeningInput, 'ground' | 'you' | 'savedMaps' | 'first'> = {}): MapOpening {
  const lastKnown = useLastKnownPlace();
  return mapOpening({ ground, you, lastKnown, savedMaps, timeZone: TIME_ZONE, first });
}

/**
 * The region of the phone's time zone as a centre and zoom: what a map's own view starts at
 * before its camera reports in.
 */
export const REGION_START = (() => {
  const { center, mapZoom } = regionalView(TIME_ZONE);
  return { center: [center.lon, center.lat] as [number, number], zoom: mapZoom };
})();
