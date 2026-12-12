import { PROPERTY_PICK, propertyOfLabelId } from '@huntclub/shared';
import { useCallback, useState } from 'react';

import { usePropertySelection } from '../club/ClubProvider';
import type { PlanProperty } from '../club/store';
import type { MapLabels } from './mapLabels';

/**
 * What the hunter picked on the Map tab: a stand (its name shows; on stands close together the
 * picker asks which first) and a property (its name tapped here, or Show on map on the Club tab:
 * Fit fits it alone).
 */
export function useMapSelection(groundProperties: readonly PlanProperty[] | undefined) {
  const [selectedStand, setSelectedStand] = useState<string | null>(null);
  // Stands close together that a tap landed on (`standGroups`): the picker asks which.
  const [pickingStands, setPickingStands] = useState<readonly string[] | null>(null);
  const { propertyId: selectedProperty, selectProperty } = usePropertySelection();
  /** A tap on a stand shows its name; on one of a group of stands (`groups`) it asks which. */
  const pressStand = useCallback((id: string, groups: MapLabels['groups']) => {
    const group = groups.get(id);
    if (group) setPickingStands(group);
    else setSelectedStand(id);
  }, []);
  const pickStand = useCallback((id: string) => {
    setPickingStands(null);
    setSelectedStand(id);
  }, []);
  const closePicker = useCallback(() => setPickingStands(null), []);
  const clearStand = useCallback(() => setSelectedStand(null), []);
  // A tap on a property's name picks it (Fit fits it alone); a tap on the picked one, all again.
  const onPropertyNamePress = useCallback(
    (labelId: string) => {
      const id = propertyOfLabelId(labelId);
      selectProperty(id === selectedProperty ? null : id);
    },
    [selectProperty, selectedProperty],
  );
  const propertyNameSpoken = useCallback(
    (labelId: string) => {
      const id = propertyOfLabelId(labelId);
      const name = groundProperties?.find((p) => p.id === id)?.name ?? '';
      return id === selectedProperty ? PROPERTY_PICK.picked(name) : PROPERTY_PICK.pick(name);
    },
    [groundProperties, selectedProperty],
  );
  return {
    selectedStand,
    pickingStands,
    pressStand,
    pickStand,
    closePicker,
    clearStand,
    selectedProperty,
    onPropertyNamePress,
    propertyNameSpoken,
  };
}

export type MapSelection = ReturnType<typeof useMapSelection>;
