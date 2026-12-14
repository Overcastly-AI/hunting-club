// Reading the admin's forms in tests.
import { screen } from '@testing-library/react';

/** An inline field error: shown under the input, which is marked invalid and points to it. */
export function expectFieldError(input: HTMLElement, message: string) {
  const error = screen.getByText(message);
  expect(input.getAttribute('aria-invalid')).toBe('true');
  expect(input.getAttribute('aria-describedby')).toContain(error.id);
}
