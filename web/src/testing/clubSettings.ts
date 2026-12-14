import { CLUB_SETTINGS } from '@huntclub/shared';
import { fireEvent, screen } from '@testing-library/react';

/** Club settings' route. */
export const SETTINGS = '#/settings';
/** The club details card's words. */
export const words = CLUB_SETTINGS.details;
/** A Club settings field, by its label. */
export const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
/** Types `value` into the field labelled `label`. */
export const type = (label: string, value: string) =>
  fireEvent.change(field(label), { target: { value } });
