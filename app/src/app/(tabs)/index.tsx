import { useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';

import { MapScreen } from '../../map/MapScreen';
import { screenshotMode } from '../../screenshot';
import { SHOT_PARAM } from '../../screenshot/shotParam';

export default function MapTab() {
  // The shot param is read only by the dev-only screenshot mode (null in every other build).
  const params = useLocalSearchParams<{ [SHOT_PARAM]?: string }>();
  const shot = params[SHOT_PARAM];
  useEffect(() => screenshotMode?.prepareMapShot(shot), [shot]);
  return <MapScreen {...screenshotMode?.mapProps(shot)} />;
}
