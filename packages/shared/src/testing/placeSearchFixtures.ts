// Set-up shared by the place search tests. Not for production code.

import { searchPlace, type PlaceSearchOptions } from '../map/placeSearch';
import { placeSearchFetch, type PlaceSearchAnswers } from '../testing';

/** The rows a search shows, as "name (detail)", from the services answering `answers`. */
export async function shown(
  query: string,
  answers: PlaceSearchAnswers,
  options?: Partial<PlaceSearchOptions>,
) {
  const { fetch } = placeSearchFetch(answers);
  const outcome = await searchPlace(query, { surface: 'web', fetch, ...options });
  if (outcome.status !== 'results') throw new Error(outcome.status);
  return outcome.results.map((r) => `${r.name} (${r.detail})`);
}
