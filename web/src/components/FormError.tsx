import type { ReactNode, Ref } from 'react';
import { formError } from './formText';

/**
 * Why a save or a request failed, under its button (announced); nothing while it has not. `ref`
 * reaches the line, for an editor that scrolls it into view.
 */
export function FormError(props: { children: ReactNode; ref?: Ref<HTMLParagraphElement> }) {
  return props.children ? (
    <p ref={props.ref} className={formError} role="alert">
      {props.children}
    </p>
  ) : null;
}
