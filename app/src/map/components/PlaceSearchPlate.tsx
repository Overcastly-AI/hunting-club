import { UI_BORDER_WIDTH } from '@huntclub/design';
import {
  FIND_YOUR_LAND,
  newestPlaceSearch,
  PLACE_SEARCH_WORDS,
  placeSearchShown,
  type PlaceResult,
  type PlaceSearched,
  type PlaceSearchNear,
} from '@huntclub/shared';
import { LocateFixed, MapPin, Search, X } from 'lucide-react-native';
import { useState } from 'react';
import { Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { makeUiStyles, spacing, uiText, useUiTheme } from '../../theme';
import { Button, ListRow, TextField } from '../../ui';
import { ControlIcon } from '../../ui/icon';

type Props = {
  /**
   * `findLand`: the club map has nowhere to open (shared asksToFindLand), so it asks, with Use my
   * location. `search`: the Search control opened it.
   */
  mode: 'findLand' | 'search';
  /** Where nearer places rank first: your fix, else the map's middle (shared placeSearchNear). */
  near: PlaceSearchNear | null;
  /** A result picked: the map goes there (resetCamera flyToPlace) and the plate closes. */
  onPick: (result: PlaceResult) => void;
  /** Use my location: asks for location the first time, then flies to you. */
  onUseLocation: () => void;
  /** Use my location is waiting for a fix. */
  locating: boolean;
  /** Location could not be found (off, or no fix): said under the button. */
  locationNote: string | null;
  onClose: () => void;
  style?: StyleProp<ViewStyle>;
};

/**
 * Find your land, and Search for a place (the club map editor; the web admin's club map has the
 * same words and search, PlaceSearch in ClubMap): a plate under the pill with the search field,
 * the places found (each a 48 px row that moves the map there), what went wrong in plain words
 * (no signal: "Search needs signal. Pan to your land or use your location."), and Use my
 * location. Search calls public US government services straight from the phone (the Census
 * geocoder and USGS), never our backend; a typed "lat, lon" works with no signal.
 */
export function PlaceSearchPlate(props: Props) {
  const styles = useStyles();
  const search = usePlaceSearch(props.near);
  const { results, message } = placeSearchShown(search.searched);
  const findLand = props.mode === 'findLand';
  return (
    <View testID="place-search" style={[styles.plate, props.style]}>
      <View style={styles.head}>
        <Text accessibilityRole="header" style={styles.title}>
          {findLand ? FIND_YOUR_LAND.title : PLACE_SEARCH_WORDS.label}
        </Text>
        <Button
          variant="ghost"
          size="icon-sm"
          icon={X}
          label={FIND_YOUR_LAND.dismiss}
          onPress={props.onClose}
        />
      </View>
      {findLand ? <Text style={styles.line}>{FIND_YOUR_LAND.line}</Text> : null}
      <SearchRow search={search} />
      {search.busy ? (
        <Text accessibilityLiveRegion="polite" style={styles.status}>
          {PLACE_SEARCH_WORDS.searching}
        </Text>
      ) : message ? (
        <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.status}>
          {message}
        </Text>
      ) : null}
      {results.length ? <PlaceResults results={results} onPick={props.onPick} /> : null}
      {findLand ? <UseMyLocation {...props} /> : null}
    </View>
  );
}

/** The search: what is typed, the newest answer, and whether one is on its way. */
function usePlaceSearch(near: PlaceSearchNear | null) {
  const [query, setQuery] = useState('');
  const [searched, setSearched] = useState<PlaceSearched | null>(null);
  const [busy, setBusy] = useState(false);
  // Only the newest search's answer shows.
  const [search] = useState(() => newestPlaceSearch({ surface: 'app' }));
  const run = async () => {
    if (!query.trim()) return;
    setBusy(true);
    const answer = await search(query, near);
    if (!answer) return;
    setBusy(false);
    setSearched(answer);
  };
  return { query, setQuery, searched, busy, run };
}

/** The search field and its button. */
function SearchRow({ search }: { search: ReturnType<typeof usePlaceSearch> }) {
  const styles = useStyles();
  const { query, busy, run } = search;
  return (
    <View style={styles.searchRow}>
      <View style={styles.field}>
        <TextField
          label={PLACE_SEARCH_WORDS.field}
          hideLabel
          placeholder={PLACE_SEARCH_WORDS.placeholder}
          value={query}
          onChangeText={search.setQuery}
          returnKeyType="search"
          autoCorrect={false}
          onSubmitEditing={() => void run()}
        />
      </View>
      <Button
        variant="default"
        size="icon"
        icon={Search}
        label={PLACE_SEARCH_WORDS.submit}
        loading={busy}
        disabled={!query.trim()}
        onPress={() => void run()}
      />
    </View>
  );
}

/** The places found, each a 48 px row that moves the map there, and whose data it is. */
function PlaceResults({
  results,
  onPick,
}: {
  results: readonly PlaceResult[];
  onPick: Props['onPick'];
}) {
  const styles = useStyles();
  const ui = useUiTheme();
  return (
    <View accessibilityLabel={PLACE_SEARCH_WORDS.results(results.length)} style={styles.results}>
      {results.map((result) => (
        <ListRow
          key={result.id}
          title={result.name}
          detail={result.detail}
          accessibilityHint={PLACE_SEARCH_WORDS.goTo}
          leading={
            <ControlIcon
              icon={MapPin}
              size={ui.control.icon}
              color={ui.colors['muted-foreground']}
            />
          }
          onPress={() => onPick(result)}
        />
      ))}
      <Text style={styles.credit}>{PLACE_SEARCH_WORDS.credit}</Text>
    </View>
  );
}

/** Use my location, and why it could not be found. */
function UseMyLocation({ locating, locationNote, onUseLocation }: Props) {
  const styles = useStyles();
  return (
    <View style={styles.locate}>
      <Button
        variant="outline"
        icon={LocateFixed}
        label={locating ? FIND_YOUR_LAND.locating : FIND_YOUR_LAND.useLocation}
        loading={locating}
        onPress={onUseLocation}
      />
      {locationNote ? (
        <Text accessibilityRole="alert" style={styles.status}>
          {locationNote}
        </Text>
      ) : null}
    </View>
  );
}

const useStyles = makeUiStyles((ui) => ({
  plate: {
    position: 'absolute',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: ui.radius.lg,
    borderWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors['hud-border'],
    backgroundColor: ui.colors.hud,
    boxShadow: ui.effects['ui-shadow-lg'],
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { ...uiText('sheetTitle'), color: ui.colors.foreground, flex: 1 },
  line: { ...uiText('body'), color: ui.colors['muted-foreground'] },
  searchRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  field: { flex: 1 },
  status: { ...uiText('body'), color: ui.colors.foreground },
  results: { gap: spacing.xs },
  credit: { ...uiText('small'), color: ui.colors['muted-foreground'] },
  locate: { gap: spacing.xs, alignItems: 'flex-start' },
}));
