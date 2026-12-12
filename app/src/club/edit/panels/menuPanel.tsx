import { STAND_MENU_ACTIONS, STAND_MOVE, type StandMenuAction } from '@huntclub/shared';
import { Move, Pencil, Trash2, type Plus } from 'lucide-react-native';

import { Tool, type Panel } from '../ShapeTools';

/** A held stand's menu (STAND_MENU_ACTIONS), its name in the peek's line and the pill. */
const MENU_ICONS: Record<StandMenuAction, typeof Plus> = {
  move: Move,
  edit: Pencil,
  delete: Trash2,
};

export function menuPanel(props: {
  name: string;
  onAction: (action: StandMenuAction) => void;
}): Panel {
  return {
    status: STAND_MOVE.menu(props.name),
    actions: STAND_MENU_ACTIONS.map((action) => (
      <Tool
        key={action}
        icon={MENU_ICONS[action]}
        label={STAND_MOVE.actions[action]}
        onPress={() => props.onAction(action)}
        words
      />
    )),
    body: null,
  };
}
