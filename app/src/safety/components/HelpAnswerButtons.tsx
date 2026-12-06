import type { HelpAnswer } from '@huntclub/mesh';

import { OptionButtons } from '../../components/OptionButtons';
import { HELP_ANSWERS, HELP_ANSWER_WORDS } from '../wording';

type Props = {
  /** The hunter's answer now, shown picked (with a tick); none yet: nothing picked. */
  answer: HelpAnswer | undefined;
  onAnswer: (answer: HelpAnswer) => void;
  /** Whose request, for the spoken labels ("I’m coming to Dale"). */
  name: string;
};

/**
 * "I’m coming" and "Can’t come" for someone else's Ask for a Hand, the picked one ticked. Tapping
 * the other changes the answer (the latest wins on every phone).
 */
export function HelpAnswerButtons({ answer, onAnswer, name }: Props) {
  const byLabel = new Map(HELP_ANSWERS.map((a) => [HELP_ANSWER_WORDS[a].button, a] as const));
  return (
    <OptionButtons
      grid
      options={[...byLabel.keys()]}
      {...(answer === undefined ? {} : { selected: HELP_ANSWER_WORDS[answer].button })}
      accessibilityLabelFor={(label) => `${label}, answer to ${name}`}
      onPress={(label) => onAnswer(byLabel.get(label)!)}
    />
  );
}
