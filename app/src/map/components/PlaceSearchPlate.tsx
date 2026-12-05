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
  const ui = useUiTheme();
  const [query, setQuery] = useState('');
  const [searched, setSearched] = useState<PlaceSearched | null>(null);
  const [busy, setBusy] = useState(false);
  // Only the newest search's answer shows.
  const [search] = useState(() => newestPlaceSearch({ surface: 'app' }));
  const run = async () => {
    if (!query.trim()) return;
    setBusy(true);
    const answer = await search(query, props.near);
    if (!answer) return;
    setBusy(false);
    setSearched(answer);
  };
  const { results, message } = placeSearchShown(searched, 'app');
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
      <View style={styles.searchRow}>
        <View style={styles.field}>
          <TextField
            label={PLACE_SEARCH_WORDS.field}
            hideLabel
            placeholder={PLACE_SEARCH_WORDS.placeholder.app}
            value={query}
            onChangeText={setQuery}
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
      {busy ? (
        <Text accessibilityLiveRegion="polite" style={styles.status}>
          {PLACE_SEARCH_WORDS.searching}
        </Text>
      ) : message ? (
        <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.status}>
          {message}
        </Text>
      ) : null}
      {results.length ? (
        <View
          accessibilityLabel={PLACE_SEARCH_WORDS.results(results.length)}
          style={styles.results}
        >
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
              onPress={() => props.onPick(result)}
            />
          ))}
          <Text style={styles.credit}>{PLACE_SEARCH_WORDS.credit.app}</Text>
        </View>
      ) : null}
      {findLand ? (
        <View style={styles.locate}>
          <Button
            variant="outline"
            icon={LocateFixed}
            label={props.locating ? FIND_YOUR_LAND.locating : FIND_YOUR_LAND.useLocation}
            loading={props.locating}
            onPress={props.onUseLocation}
          />
          {props.locationNote ? (
            <Text accessibilityRole="alert" style={styles.status}>
              {props.locationNote}
            </Text>
          ) : null}
        </View>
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
