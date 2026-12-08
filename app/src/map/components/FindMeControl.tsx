import type { LatLon } from '@huntclub/mesh';
import { LocateFixed } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { makeUiStyles } from '../../theme';
import { ControlCell, groupSurface } from './MapControls';

/** What Find me does, said after its name. */
export const FIND_ME_HINT = 'Centres the map on where you are. Works with no signal.';

/**
 * Find me's press: finds the phone (`locate`, useYourLocation's: it explains and asks for location
 * the first time, offers Settings when it is off, and says when no GPS fix came in time, on iOS
 * and Android alike), then hands the fix to `onFound`. A second press while looking does nothing.
 * GPS needs no signal, so it works offline.
 */
export function useFindMe(
  locate: () => Promise<LatLon | null>,
  onFound: (at: LatLon) => void,
): { finding: boolean; findMe: () => Promise<void> } {
  const [finding, setFinding] = useState(false);
  const busy = useRef(false);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );
  const findMe = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setFinding(true);
    try {
      const at = await locate();
      if (at && mounted.current) onFound(at);
    } catch {
      // Location unavailable (the system's own error): the map stays where it is.
    } finally {
      busy.current = false;
      if (mounted.current) setFinding(false);
    }
  }, [locate, onFound]);
  return { finding, findMe };
}

/**
 * Find me on its own (the map controls' cell, its short name under the crosshair): for a map
 * that has no reset, such as drawing a shape or editing the club map. Every interactive map has
 * Find me: here, or in its MapControls.
 */
export function FindMeControl({
  locate,
  onFound,
  style,
}: {
  locate: () => Promise<LatLon | null>;
  onFound: (at: LatLon) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();
  const { finding, findMe } = useFindMe(locate, onFound);
  return (
    <View testID="find-me" style={[styles.group, style]}>
      <ControlCell
        control="findMe"
        hint={FIND_ME_HINT}
        icon={LocateFixed}
        busy={finding}
        onPress={() => void findMe()}
      />
    </View>
  );
}

const useStyles = makeUiStyles((ui) => ({ group: groupSurface(ui) }));
