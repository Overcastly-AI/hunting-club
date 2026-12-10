import { labelText } from '@huntclub/ui/components/label';
import { radioBox } from '@huntclub/ui/components/radio-group';
import { cn } from '@huntclub/ui/lib/utils';
import { skeletonFill } from '@huntclub/ui/components/skeleton';
import type { ReactNode } from 'react';
import { WordsShape } from './shapes';

// ChoiceGroup's frame, which its placeholder (ChoiceGroupShape) draws too, so a placeholder of
// Billing's Subscribe card stands as tall as the card (UI review 2026-12-09, round 4). No radio
// code here: placeholders are in the app's first chunk.

/** Each part's classes, ChoiceGroup's and its placeholder's. */
export const CHOICE = {
  group: 'grid gap-1',
  name: 'm-0 text-section-head text-muted-foreground',
  /** The radios' list (RadioGroup's own grid, its rows touching). */
  list: 'grid gap-0',
  row: 'flex min-h-list-row items-center gap-3 px-2 py-1',
  label: 'flex-1 gap-3 self-stretch',
  words: 'grid gap-0.5',
  hint: 'text-small font-normal text-muted-foreground',
} as const;

/** A ChoiceGroup's place while it loads: its name and rows, the words unseen on the fill. */
export function ChoiceGroupShape(props: {
  label: string;
  choices: readonly { label: ReactNode; hint?: ReactNode }[];
}) {
  return (
    <div className={CHOICE.group} aria-hidden>
      <p className={CHOICE.name}>
        <WordsShape>{props.label}</WordsShape>
      </p>
      <div className={CHOICE.list}>
        {props.choices.map(({ label, hint }, i) => (
          <div key={i} className={CHOICE.row}>
            <span className={cn(radioBox, skeletonFill)} />
            <span className={cn(labelText, CHOICE.label)}>
              <span className={CHOICE.words}>
                <span>
                  <WordsShape>{label}</WordsShape>
                </span>
                {hint ? (
                  <span className={CHOICE.hint}>
                    <WordsShape>{hint}</WordsShape>
                  </span>
                ) : null}
              </span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
