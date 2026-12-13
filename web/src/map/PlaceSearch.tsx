import {
  FIND_YOUR_LAND,
  newestPlaceSearch,
  PLACE_SEARCH_WORDS,
  type PlaceSearchOptions,
  placeSearchShown,
  type PlaceResult,
  type PlaceSearched,
  type PlaceSearchNear,
} from '@huntclub/shared';
import { Button } from '@huntclub/ui/components/button';
import { Input } from '@huntclub/ui/components/input';
import { hudSurface } from '@huntclub/ui/lib/styles';
import { cn } from '@huntclub/ui/lib/utils';
import { LocateFixed, MapPin, Search, X } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { MAP_SLOTS } from './slots';

interface PlaceSearchProps {
  /** `findLand`: the map has nowhere to open (shared asksToFindLand). `search`: Search opened it. */
  mode: 'findLand' | 'search';
  /** The street address lookup: the club API's geocode route for this club (ClubApi.searchAddress). */
  geocode?: PlaceSearchOptions['geocode'];
  /** Where nearer places rank first: the map's middle once it shows somewhere (placeSearchNear). */
  near: PlaceSearchNear | null;
  onPick: (result: PlaceResult) => void;
  /** Use my location (findLand): null where this browser cannot find where it is. */
  onUseLocation: (() => void) | null;
  locating: boolean;
  /** Location could not be found: said under the button. */
  locationNote: string | null;
  onClose: () => void;
}

/**
 * Find your land, and Search for a place, on the web admin's club map: the app's club map editor
 * has the same words and search (PlaceSearchPlate). A plate over the middle of the map with the
 * search field, the places found (each a 48 px row that moves the map there), what went wrong in
 * plain words, and Use my location. Names go to public USGS services straight from the browser
 * (placeSearchOrigins('web'), in the CSP's connect-src); a street address goes to the club API's
 * geocode route (`geocode`), which asks the Census, as the browser cannot (no CORS headers).
 */
export function PlaceSearch(props: PlaceSearchProps) {
  const title = useId();
  const search = usePlaceQuery(props.geocode, props.near);
  const findLand = props.mode === 'findLand';
  return (
    <section
      data-slot={MAP_SLOTS.placeSearch}
      aria-labelledby={title}
      className={cn(
        // Centred in the map left of the icon stack, an inset clear of it, as the pill is: on an SE
        // upright a card centred on the whole map covered Find me.
        'absolute top-1/2 left-[calc((100%-var(--map-chrome-inset)-var(--map-chrome-stack-button))/2)] z-3 grid max-h-[calc(100%-2*var(--map-chrome-inset))] w-[min(var(--container-phone),calc(100%-3*var(--map-chrome-inset)-var(--map-chrome-stack-button)))] -translate-1/2 gap-3 overflow-y-auto rounded-lg p-4',
        hudSurface,
      )}
    >
      <div className="flex items-center gap-2">
        <h3 id={title} className="m-0 flex-1 text-sheet-title text-foreground">
          {findLand ? FIND_YOUR_LAND.title : PLACE_SEARCH_WORDS.label}
        </h3>
        <Button
          variant="ghost"
          size="icon"
          aria-label={FIND_YOUR_LAND.dismiss}
          onClick={props.onClose}
        >
          <X aria-hidden />
        </Button>
      </div>
      {findLand ? (
        <p className="m-0 text-body text-muted-foreground">{FIND_YOUR_LAND.line}</p>
      ) : null}
      <SearchForm {...search} />
      <p role="status" className="m-0 text-body text-foreground empty:hidden">
        {search.busy ? PLACE_SEARCH_WORDS.searching : search.message}
      </p>
      {search.results.length && !search.busy ? (
        <PlaceResults results={search.results} onPick={props.onPick} />
      ) : null}
      {findLand && props.onUseLocation ? (
        <UseLocation
          onUseLocation={props.onUseLocation}
          locating={props.locating}
          note={props.locationNote}
        />
      ) : null}
    </section>
  );
}

/**
 * What is typed and what it found: only the newest search's answer shows, busy until it
 * answers. Names go to USGS from the browser, a street address to `geocode`.
 */
function usePlaceQuery(
  geocode: PlaceSearchOptions['geocode'] | undefined,
  near: PlaceSearchNear | null,
) {
  const [query, setQuery] = useState('');
  const [searched, setSearched] = useState<PlaceSearched | null>(null);
  const [busy, setBusy] = useState(false);
  // Only the newest search's answer shows.
  const [search] = useState(() =>
    newestPlaceSearch({ surface: 'web', ...(geocode ? { geocode } : {}) }),
  );
  const run = async (e: FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setBusy(true);
    const answer = await search(query, near);
    if (!answer) return;
    setBusy(false);
    setSearched(answer);
  };
  return { query, setQuery, busy, run, ...placeSearchShown(searched) };
}

/** The search field and its button. */
function SearchForm(props: {
  query: string;
  setQuery: (query: string) => void;
  busy: boolean;
  run: (e: FormEvent) => Promise<void>;
}) {
  return (
    <form role="search" className="flex items-start gap-2" onSubmit={(e) => void props.run(e)}>
      <Input
        type="search"
        aria-label={PLACE_SEARCH_WORDS.field}
        placeholder={PLACE_SEARCH_WORDS.placeholder}
        autoComplete="off"
        value={props.query}
        onChange={(e) => props.setQuery(e.target.value)}
        autoFocus
      />
      <Button
        type="submit"
        size="icon"
        aria-label={PLACE_SEARCH_WORDS.submit}
        aria-busy={props.busy || undefined}
        disabled={!props.query.trim()}
      >
        <Search aria-hidden />
      </Button>
    </form>
  );
}

/** The places found, each a 48 px row that moves the map there, and whose data it is. */
function PlaceResults(props: {
  results: readonly PlaceResult[];
  onPick: (result: PlaceResult) => void;
}) {
  const { results } = props;
  return (
    <div className="grid gap-1">
      <ul
        aria-label={PLACE_SEARCH_WORDS.results(results.length)}
        className="m-0 grid list-none p-0"
      >
        {results.map((result) => (
          <li key={result.id}>
            <Button
              variant="ghost"
              className="h-auto min-h-12 w-full justify-start py-2 text-left whitespace-normal"
              aria-description={PLACE_SEARCH_WORDS.goTo}
              onClick={() => props.onPick(result)}
            >
              <MapPin aria-hidden className="text-muted-foreground" />
              <span className="grid">
                <span>{result.name}</span>
                <span className="text-small font-normal text-muted-foreground">
                  {result.detail}
                </span>
              </span>
            </Button>
          </li>
        ))}
      </ul>
      <p className="m-0 text-small text-muted-foreground">{PLACE_SEARCH_WORDS.credit}</p>
    </div>
  );
}

/** Use my location, and why it could not be found. */
function UseLocation(props: { onUseLocation: () => void; locating: boolean; note: string | null }) {
  return (
    <div className="grid justify-items-start gap-1">
      <Button
        variant="outline"
        aria-busy={props.locating || undefined}
        onClick={props.onUseLocation}
      >
        <LocateFixed aria-hidden />
        {props.locating ? FIND_YOUR_LAND.locating : FIND_YOUR_LAND.useLocation}
      </Button>
      {props.note ? (
        <p role="alert" className="m-0 text-body text-foreground">
          {props.note}
        </p>
      ) : null}
    </div>
  );
}
