import { View } from 'react-native';

import { useUiTheme } from '../../theme';
import { MESH_TONE_COLOR, type MeshTone } from '../meshStatus';

/**
 * The mesh's dot (the map pill, the clubhouse board's link), its tone told by shape as well as
 * colour, so it reads without colour: filled when radios are heard, a ring once the mesh is
 * quiet, a dash with no radio. Screen readers hear the tone in words from the control it is in.
 */
export function MeshDot({ tone, size, testID }: { tone: MeshTone; size: number; testID?: string }) {
  const color = useUiTheme().colors[MESH_TONE_COLOR[tone]];
  // A quarter of the dot: the ring's width and the dash's height.
  const stroke = size / 4;
  const shape =
    tone === 'ok'
      ? { height: size, backgroundColor: color }
      : tone === 'quiet'
        ? { height: size, borderWidth: stroke, borderColor: color }
        : { height: stroke, backgroundColor: color };
  return <View testID={testID} style={{ width: size, borderRadius: size / 2, ...shape }} />;
}
