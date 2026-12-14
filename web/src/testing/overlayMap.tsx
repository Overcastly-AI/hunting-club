// The club map with its own layer choices, for tests of its overlays, styles and legends.
import type { LayerChoices } from '@huntclub/shared';
import { screen } from '@testing-library/react';
import { useState } from 'react';
import { ClubMap } from '../map/ClubMap';
import { SAMPLE_PLAN } from '../map/sampleProperty';
import { slot } from '../map/slots';
import { liveGround, styleLayerIds } from './fakeGround';

/** The plan with its own layer choices, as My club keeps them. */
export function ChoicesMap(props: { start: LayerChoices; seen?: (choices: LayerChoices) => void }) {
  const [layers, setLayers] = useState(props.start);
  return (
    <ClubMap
      {...SAMPLE_PLAN}
      label="Club"
      interactive
      layers={layers}
      onLayersChange={(next) => {
        props.seen?.(next);
        setLayers(next);
      }}
    />
  );
}

/** The map's box. */
export const mapBox = () =>
  screen.getByRole('application', { name: /^Club/ }).closest(slot('map'))!;

/** The ground's layer ids, bottom first, under the club's own (clubLayers.ts). */
export const drawnLayerIds = () => styleLayerIds(liveGround()!.style);

/**
 * Elements with a style attribute, but for the ground's markers and the map's box, whose
 * `--map-credit-rise` (how far the legend rises over the credit) is set through the CSSOM, which
 * the CSP's style-src 'self' allows: none of ours.
 */
export const inlineStyled = (within: ParentNode) =>
  within.querySelectorAll(`[style]:not(${slot('groundMarker')}):not(${slot('map')})`);

/** The ground's style layer `id`. */
export const groundLayer = (id: string) => liveGround()!.style.layers.find((l) => l.id === id)!;
