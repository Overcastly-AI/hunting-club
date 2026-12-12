import { Button } from '@huntclub/ui/components/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@huntclub/ui/components/tooltip';
import { Check, Copy } from 'lucide-react';
import { useEffect, useState } from 'react';

/** How long the button says "Copied", in ms. */
export const COPIED_MS = 2000;

type State = 'idle' | 'copied' | 'failed';

/**
 * Copies `text` to the clipboard (redesign spec 6.6: an outline icon button beside the field
 * that holds it). Its name says what happened for 2 s ("Copied", "Could not copy"), announced
 * politely; when the browser will not copy, the field is still there to copy by hand.
 */
export function CopyButton(props: { text: string; label: string }) {
  const [state, setState] = useState<State>('idle');
  useEffect(() => {
    if (state === 'idle') return;
    const timer = setTimeout(() => setState('idle'), COPIED_MS);
    return () => clearTimeout(timer);
  }, [state]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(props.text);
      setState('copied');
    } catch {
      setState('failed');
    }
  };

  const name = state === 'copied' ? 'Copied' : state === 'failed' ? 'Could not copy' : props.label;
  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="outline" size="icon" aria-label={name} onClick={() => void copy()}>
            {state === 'copied' ? <Check aria-hidden /> : <Copy aria-hidden />}
          </Button>
        </TooltipTrigger>
        <TooltipContent>{name}</TooltipContent>
      </Tooltip>
      <span role="status" className="sr-only">
        {state === 'copied'
          ? 'Copied'
          : state === 'failed'
            ? 'Could not copy. Select it and copy it by hand.'
            : ''}
      </span>
    </>
  );
}
