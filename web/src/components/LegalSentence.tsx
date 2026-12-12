import { LEGAL_DOCS, LEGAL_PATHS, type LegalSentence as Sentence } from '@huntclub/shared';
import { focusRing } from '@huntclub/ui/lib/styles';
import { cn } from '@huntclub/ui/lib/utils';
import { Fragment } from 'react';

/** A Terms or Privacy Policy link in a line of small print: muted, a 48 px target on touch. */
export const legalLink = cn(
  'relative hit rounded-sm underline underline-offset-4 hover:text-foreground',
  focusRing,
);

/**
 * A shared sentence naming the Terms and Privacy Policy (sign-in, Billing), each document a link
 * to its page on this domain (LEGAL_PATHS).
 */
export function LegalSentence(props: { sentence: Sentence; className?: string }) {
  return (
    <p className={cn('m-0 text-small text-muted-foreground', props.className)}>
      {props.sentence.map((part, i) =>
        typeof part === 'string' ? (
          <Fragment key={i}>{part}</Fragment>
        ) : (
          <a key={i} className={legalLink} href={LEGAL_PATHS[part.doc]}>
            {LEGAL_DOCS[part.doc].title}
          </a>
        ),
      )}
    </p>
  );
}
