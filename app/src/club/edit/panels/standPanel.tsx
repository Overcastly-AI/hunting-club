import {
  isPlaced,
  PLACE_NAME_MAX,
  PUT_AT_CROSS,
  STAND_PLACE_STEP,
  STAND_TYPE_LABELS,
  STAND_TYPES,
  type StandDraft,
  type StandType,
} from '@huntclub/shared';
import { Crosshair } from 'lucide-react-native';

import { OptionButtons } from '../../../components/OptionButtons';
import { TextField } from '../../../ui';
import { editCopy } from '../copy';
import { ErrorText, HowText, LabelText, Tool, type Panel } from '../ShapeTools';

const TYPE_OPTIONS = STAND_TYPES.map((type) => STAND_TYPE_LABELS[type]);
const typeOf = (label: string) =>
  STAND_TYPES.find((type) => STAND_TYPE_LABELS[type] === label) as StandType;

/** Placing a stand: the next step and Put at the cross at the peek; its name and type above. */
export function standPanel(props: {
  draft: StandDraft;
  onChange: (draft: StandDraft) => void;
  onPutAtCross: () => void;
  canPutAtCross: boolean;
  onNameFocus: () => void;
  nameError: string | null;
  error: string | null;
}): Panel {
  const { draft } = props;
  const placed = isPlaced(draft);
  return {
    status: placed ? STAND_PLACE_STEP.placed : STAND_PLACE_STEP.unplaced,
    actions: (
      <Tool
        icon={Crosshair}
        label={PUT_AT_CROSS}
        disabled={!props.canPutAtCross}
        onPress={props.onPutAtCross}
        words
      />
    ),
    body: (
      <>
        <HowText>{placed ? editCopy.standHow.placed : editCopy.standHow.unplaced}</HowText>
        <TextField
          label={editCopy.standName}
          value={draft.name}
          maxLength={PLACE_NAME_MAX}
          onFocus={props.onNameFocus}
          onChangeText={(name) => props.onChange({ ...draft, name })}
          {...(props.nameError ? { error: props.nameError } : {})}
        />
        <LabelText text={editCopy.standType} />
        <OptionButtons
          options={TYPE_OPTIONS}
          selected={STAND_TYPE_LABELS[draft.type]}
          onPress={(label) => props.onChange({ ...draft, type: typeOf(label) })}
        />
        <ErrorText error={props.error} />
      </>
    ),
  };
}
