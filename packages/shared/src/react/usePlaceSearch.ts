// A search plate's state, shared by the app's PlaceSearchPlate and the web admin's PlaceSearch
// (React only, so it is a subpath of its own: `@huntclub/shared/usePlaceSearch`; Lambdas never
// load React).
import { useState } from 'react';
import {
  newestPlaceSearch,
  placeSearchShown,
  type PlaceResult,
  type PlaceSearched,
  type PlaceSearchNear,
  type PlaceSearchOptions,
} from '../map/placeSearch';

export type PlaceSearchState = {
  /** What is typed. */
  query: string;
  setQuery: (query: string) => void;
  /** A search is on its way (the newest one has not answered yet). */
  busy: boolean;
  /** Searches for what is typed, ranked near `near` as it is now; a blank query asks nothing. */
  run: () => Promise<void>;
  /** The newest search's places found (none before the first answer). */
  results: readonly PlaceResult[];
  /** What went wrong with the newest search, in plain words (null: nothing to say). */
  message: string | null;
};

/**
 * What is typed and what it found: only the newest search's answer shows (a slow earlier one
 * never replaces it), busy until that answer comes. `options` are read once, on the first render
 * (the surface, and the web admin's street address lookup); `near` as each search is asked.
 */
export function usePlaceSearch(
  options: PlaceSearchOptions,
  near: PlaceSearchNear | null,
): PlaceSearchState {
  const [query, setQuery] = useState('');
  const [searched, setSearched] = useState<PlaceSearched | null>(null);
  const [busy, setBusy] = useState(false);
  // Only the newest search's answer shows.
  const [search] = useState(() => newestPlaceSearch(options));
  const run = async () => {
    if (!query.trim()) return;
    setBusy(true);
    const answer = await search(query, near);
    if (!answer) return;
    setBusy(false);
    setSearched(answer);
  };
  return { query, setQuery, busy, run, ...placeSearchShown(searched) };
}
