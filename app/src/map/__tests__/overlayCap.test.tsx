// The overlays' cap in the Map layers sheet (shared OVERLAY_LIMIT and
// overlaysToMakeRoom): turning on one too many asks which one to turn off. Every raster overlay
// there is fits under the real limit today, so the limit is lowered here to reach the prompt.
import {
  chooseBasemap,
  DEFAULT_LAYER_CHOICES,
  OVERLAY_LAYERS,
  OVERLAY_LIMIT_PROMPT,
  switchOverlay,
  type LayerChoices,
} from '@huntclub/shared';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';

import { LayersSheet } from '../components/LayersSheet';
import { RESET_LAYERS } from '../components/layers/layersWords';
import { layersSheetChoices, layersSheetSaving } from '../../test-utils/mapFixtures';

jest.mock('@huntclub/shared', () => ({
  ...jest.requireActual('@huntclub/shared'),
  OVERLAY_LIMIT: 2,
}));

// On the plain aerial: Hybrid's own shading, water and roads do not count.
const TWO_ON = switchOverlay(
  switchOverlay(chooseBasemap(DEFAULT_LAYER_CHOICES, 'aerial'), 'hillshade', true),
  'water',
  true,
);

/** The sheet over its own choices, as the Map tab keeps them; `seen` gets every change. */
function Harness({ seen }: { seen: (choices: LayerChoices) => void }) {
  const [choices, setChoices] = useState(TWO_ON);
  return (
    <LayersSheet
      visible
      {...layersSheetChoices()}
      choices={choices}
      onChoicesChange={(next) => {
        seen(next);
        setChoices(next);
      }}
      packs={[]}
      progress={{}}
      saving={layersSheetSaving()}
      onClose={jest.fn()}
    />
  );
}

const switchState = (label: string) =>
  screen.getByRole('switch', { name: label }).props.accessibilityState.checked as boolean;

it('asks which overlay to turn off, and turns the new one on in its place', async () => {
  const seen = jest.fn();
  await render(<Harness seen={seen} />);
  await fireEvent.press(screen.getByRole('switch', { name: OVERLAY_LAYERS.contours.label }));
  // Nothing changes until the hunter picks.
  expect(seen).not.toHaveBeenCalled();
  expect(screen.getByText(OVERLAY_LIMIT_PROMPT.title)).toBeTruthy();
  expect(screen.getByText(OVERLAY_LIMIT_PROMPT.body(OVERLAY_LAYERS.contours.label))).toBeTruthy();
  // One 48 px row per raster overlay that is on.
  for (const id of ['hillshade', 'water'] as const) {
    expect(
      screen.getByRole('button', { name: OVERLAY_LIMIT_PROMPT.turnOff(OVERLAY_LAYERS[id].label) }),
    ).toBeTruthy();
  }
  await fireEvent.press(
    screen.getByRole('button', {
      name: OVERLAY_LIMIT_PROMPT.turnOff(OVERLAY_LAYERS.water.label),
    }),
  );
  expect(seen).toHaveBeenCalledTimes(1);
  expect(seen.mock.calls[0][0].on).toMatchObject({ hillshade: true, water: false, contours: true });
  // Back on the layers, as chosen.
  expect(switchState(OVERLAY_LAYERS.contours.label)).toBe(true);
  expect(switchState(OVERLAY_LAYERS.water.label)).toBe(false);
});

it('keeps everything as it was when the hunter declines', async () => {
  const seen = jest.fn();
  await render(<Harness seen={seen} />);
  await fireEvent.press(screen.getByRole('switch', { name: OVERLAY_LAYERS.roads.label }));
  await fireEvent.press(screen.getByRole('button', { name: OVERLAY_LIMIT_PROMPT.cancel }));
  expect(seen).not.toHaveBeenCalled();
  expect(switchState(OVERLAY_LAYERS.roads.label)).toBe(false);
  expect(screen.getByRole('button', { name: RESET_LAYERS })).toBeTruthy();
  // Marks never count: stands go off and on without asking.
  await fireEvent.press(screen.getByRole('switch', { name: OVERLAY_LAYERS.stands.label }));
  await fireEvent.press(screen.getByRole('switch', { name: OVERLAY_LAYERS.stands.label }));
  expect(seen).toHaveBeenCalledTimes(2);
});
