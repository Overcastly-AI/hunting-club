import { PUT_AT_CROSS, STAND_MOVE } from '@huntclub/shared';
import { Crosshair } from 'lucide-react-native';

import { HowText, Tool, type Panel } from '../ShapeTools';

/** Moving a stand with its menu's Move: drag it, tap the map, or Put at the cross. */
export function movePanel(props: { onPutAtCross: () => void; canPutAtCross: boolean }): Panel {
  return {
    status: STAND_MOVE.step,
    actions: (
      <Tool
        icon={Crosshair}
        label={PUT_AT_CROSS}
        disabled={!props.canPutAtCross}
        onPress={props.onPutAtCross}
        words
      />
    ),
    body: <HowText>{STAND_MOVE.how}</HowText>,
  };
}
