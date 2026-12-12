import type { ReactNode } from 'react';
import { formError } from './formText';

/** Why a save or a request failed, under its button (announced); nothing while it has not. */
export function FormError(props: { children: ReactNode }) {
  return props.children ? (
    <p className={formError} role="alert">
      {props.children}
    </p>
  ) : null;
}
