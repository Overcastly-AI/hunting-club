import { mapChrome } from '@huntclub/design';
import { GeoJSONSource, Layer, Marker } from '@maplibre/maplibre-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Animated, Easing, View } from 'react-native';

import { useReduceMotion } from '../../hooks/useReduceMotion';

import { makeUiStyles, sizes, useMapPicture } from '../../theme';
import { scentConeRing, scentLabelPosition } from '../geo';
import { YOUR_SCENT, yourAccessibilityLabel } from '../labels';
import type { LatLon } from '@huntclub/mesh';
import { HaloText } from './HaloText';
import { MapLabel } from './MapLabel';
import { labelFromBox, markerAnchor } from './MarkerHitArea';

type Props = {
  position: LatLon;
  /** Where the wind blows from, in degrees. No cone while calm or unknown. */
  windFromDeg?: number | null;
};

const PULSE_MS = 1800;

/** The label beside your dot. */
export const YOU = 'You';

/** Your dot (redesign spec 3): 16 px, a 2.5 px plate edge, and a 6 px primary halo around it. */
const { you: DOT } = mapChrome.markers;
/** The halo at its largest: the dot and 6 px round it. */
const HALO = DOT.dot + 2 * DOT.halo;
/** The box the dot sits in: the 48 px of every marker. */
const BOX = sizes.minTapTarget;

/** Anchored so the centre of your dot (not the row with its label) is on your position. */
const YOU_ANCHOR = markerAnchor(BOX);

/**
 * Your orange dot (the one orange dot on any map) in its halo, the "You" label in the one orange
 * text (`accentText`), and your scent cone drifting downwind. The halo breathes, still under
 * reduced motion; the cone is a map symbol, the same in both themes.
 */
export function YouMarker({ position, windFromDeg }: Props) {
  const styles = useStyles();
  const showScent = windFromDeg !== undefined && windFromDeg !== null;
  return (
    <>
      {showScent ? <ScentCone position={position} windFromDeg={windFromDeg} /> : null}
      <Marker id="you" lngLat={[position.lon, position.lat]} {...YOU_ANCHOR}>
        <View accessible accessibilityLabel={yourAccessibilityLabel(showScent)} style={styles.row}>
          <View style={styles.box}>
            <Pulse />
            <View style={styles.dot} />
          </View>
          <MapLabel text={YOU} color="primary-text" style={styles.label} />
        </View>
      </Marker>
    </>
  );
}

function ScentCone({ position, windFromDeg }: { position: LatLon; windFromDeg: number }) {
  const cone = useMemo<GeoJSON.Feature<GeoJSON.Polygon>>(
    () => ({
      type: 'Feature',
      properties: {},
      geometry: { type: 'Polygon', coordinates: [scentConeRing(position, windFromDeg)] },
    }),
    [position, windFromDeg],
  );
  const label = scentLabelPosition(position, windFromDeg);
  const { you } = useMapPicture();
  return (
    <>
      <GeoJSONSource id="your-scent" data={cone}>
        <Layer
          id="your-scent-fill"
          type="fill"
          paint={{ 'fill-color': you, 'fill-opacity': DOT.cone.fill }}
        />
        <Layer
          id="your-scent-line"
          type="line"
          paint={{
            'line-color': you,
            'line-opacity': DOT.cone.edge,
            'line-width': DOT.cone.width,
          }}
        />
      </GeoJSONSource>
      <Marker id="your-scent-label" lngLat={[label.lon, label.lat]} anchor="center">
        <HaloText importantForAccessibility="no" accessibilityElementsHidden>
          {YOUR_SCENT}
        </HaloText>
      </Marker>
    </>
  );
}

function Pulse() {
  const styles = useStyles();
  const [progress] = useState(() => new Animated.Value(0));
  const reduceMotion = useReduceMotion();
  useEffect(() => {
    if (reduceMotion) return;
    const loop = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: PULSE_MS,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [progress, reduceMotion]);
  const scale = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [DOT.dot / HALO, 1],
  });
  // Still under reduced motion: the halo at its full size, at its 22%.
  const fade = reduceMotion
    ? DOT.haloAlpha
    : progress.interpolate({ inputRange: [0, 1], outputRange: [DOT.haloAlpha, 0] });
  return (
    <Animated.View
      style={[styles.pulse, { opacity: fade, transform: reduceMotion ? [] : [{ scale }] }]}
    />
  );
}

const useStyles = makeUiStyles((ui) => ({
  row: { flexDirection: 'row', alignItems: 'center' },
  box: { width: BOX, height: BOX, alignItems: 'center', justifyContent: 'center' },
  pulse: {
    position: 'absolute',
    width: HALO,
    height: HALO,
    borderRadius: ui.radius.full,
    backgroundColor: ui.colors.primary,
  },
  dot: {
    width: DOT.dot,
    height: DOT.dot,
    borderRadius: ui.radius.full,
    backgroundColor: ui.colors.primary,
    borderWidth: DOT.border,
    borderColor: ui.colors.card,
    boxShadow: ui.effects['ui-shadow-lg'],
  },
  label: { marginLeft: labelFromBox(DOT.dot) },
}));
