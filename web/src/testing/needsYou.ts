// Reading My club's Needs you list in tests.
import { screen, within } from '@testing-library/react';
import { slot } from '../map/slots';

/** The Needs you list's rows: title, detail and where its button goes ("In the app" if none). */
export async function needsYou() {
  const section = (await screen.findByRole('heading', { level: 2, name: /^Needs you/ })).closest(
    'section',
  )!;
  return within(section)
    .queryAllByRole('listitem')
    .map((row) => ({
      text: row.querySelector(slot('needsYouText'))!.textContent,
      to:
        row.querySelector('a')?.getAttribute('href') ?? row.textContent!.match(/In the app$/)?.[0],
    }));
}
