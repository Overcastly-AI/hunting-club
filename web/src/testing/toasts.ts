import { screen, waitFor } from '@testing-library/react';

/** A success toast's title, once it shows. */
export const toastSays = (title: string) =>
  waitFor(() =>
    expect(screen.getAllByRole('status').some((s) => s.textContent?.includes(title))).toBe(true),
  );
