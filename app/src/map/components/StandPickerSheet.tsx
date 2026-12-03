import { STAND_PICKER } from '@huntclub/design';

import { StandSquare } from '../../components/StandSquare';
import { useUiTheme } from '../../theme';
import { Sheet } from '../../ui';
import { openStandAccessibilityLabel } from '../labels';
import type { OpenStandOnMap } from '../types';
import { SheetRow } from './SheetRow';

type Props = {
  /** The stands close together that a tap landed on (`standGroups`), in the map's order. */
  stands: readonly OpenStandOnMap[];
  visible: boolean;
  /** A row: shows that stand's name on the map. */
  onSelect: (id: string) => void;
  onClose: () => void;
};

/**
 * Which stand? Where stands' 48 px targets overlap on the map (a low zoom, or stands a few
 * metres apart), a tap on any of them lists them all here, one 48 px row each with its tile and
 * name, so no stand hides another (docs/DESIGN.md "Map chrome" 8; the web floats the same list
 * beside the stand).
 */
export function StandPickerSheet({ stands, visible, onSelect, onClose }: Props) {
  const ui = useUiTheme();
  return (
    <Sheet visible={visible} title={STAND_PICKER.title} onClose={onClose}>
      {stands.map((stand) => (
        <SheetRow
          key={stand.id}
          testID="stand-picker-row"
          leading={<StandSquare type={stand.type} size={ui.control.avatar} />}
          title={stand.name}
          accessibilityLabel={openStandAccessibilityLabel(stand)}
          onPress={() => onSelect(stand.id)}
        />
      ))}
    </Sheet>
  );
}
