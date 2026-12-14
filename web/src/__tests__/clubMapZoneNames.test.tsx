// The club map's zone names (placeMapLabels, as in the app): the dashed edge, the name just
// inside it, moved off a stand on its spot, drawn like stand names.
import { render, screen } from '@testing-library/react';
import { LABEL_HEIGHT, mapChrome, mapPictures, sizes } from '@huntclub/design';
import { zoneLayers } from '@huntclub/shared/clubLayers';
import { ClubMap } from '../map/ClubMap';
import { CLUB_LAYER_IDS } from '../map/clubLayers';
import { haloText } from '../map/classes';
import { markerAt as markerOf, translateOf } from '../testing/mapPointer';
import { slot } from '../map/slots';
import { liveGround } from '../testing/fakeGround';
import { drawStands, WEST } from '../testing/clubMap';
import { laidOutAs } from '../testing/mapChrome';

afterEach(() => vi.restoreAllMocks());

// About 250 by 220 m: the map fits it well past the label zoom.
const ZONE = {
  id: 'n40',
  name: 'North 40',
  boundary: {
    type: 'Polygon',
    coordinates: [
      [
        [-90, 40],
        [-89.997, 40],
        [-89.997, 40.002],
        [-90, 40.002],
        [-90, 40],
      ],
    ],
  },
};
/** A stand on the zone's north edge, right where its name would sit. */
const ON_NAME = { ...WEST, id: 'oak', name: 'Big Oak Ladder', lon: -89.9985, lat: 40.002 };
/** A stand well inside the zone, clear of its name. */
const SOUTH = { ...WEST, id: 'south', name: 'Creek Stand', lon: -89.9985, lat: 40.0002 };
const baseline = mapChrome.labels.text.size * 0.35;

function draw(stands: (typeof WEST)[], onZoneSelect?: () => void) {
  laidOutAs(1000, 600);
  const { unmount } = render(
    <ClubMap
      zones={[ZONE]}
      stands={stands}
      label="Zones"
      onStandSelect={() => {}}
      {...(onZoneSelect ? { onZoneSelect } : {})}
    />,
  );
  const map = screen.getByRole('group', { name: 'Zones' });
  expect(Number(map.getAttribute('data-zoom'))).toBeGreaterThanOrEqual(mapChrome.labels.minZoom);
  // The name's middle: a button's own translate, else the text's baseline less its drop (on
  // the marker MapLibre pins at the zone).
  const text = document.querySelector(slot('zoneLabel'));
  const button = text?.closest(slot('zoneButton'));
  const centreY = !text
    ? null
    : button
      ? translateOf(button)[1]
      : markerOf(text)[1] + Number(text.getAttribute('y')) - baseline;
  const stand = (name: string) =>
    translateOf(screen.getByRole('button', { name: new RegExp(`^${name},`) }));
  return { centreY, stand, unmount };
}

describe("the club map's zone names (placeMapLabels, as in the app): the edge and the spot", () => {
  it('dashes the edge in the zone colour over a light halo, as the app does (zoneLayers)', () => {
    draw([SOUTH]);
    // MapLibre draws them: the app's own layers, the wash and halo first, the dashes over them,
    // in the theme's zone colours, over everything the style draws.
    const id = CLUB_LAYER_IDS.zones;
    const { shapes, dashes } = zoneLayers(id, mapPictures.dark.zone, { onLight: false });
    const layers = liveGround()!.style.layers.filter((l) => l.id.startsWith(`${id}-`));
    expect(layers).toEqual([...shapes, ...dashes]);
    expect(liveGround()!.style.layers.at(-1)!.id).toBe(`${id}-dashes`);
  });

  it('sits just inside the north edge where no stand is near', () => {
    const { centreY, stand } = draw([SOUTH]);
    expect(centreY).not.toBeNull();
    expect(stand(SOUTH.name)[1] - centreY!).toBeGreaterThan(sizes.minTapTarget);
  });
});

describe("the club map's zone names (placeMapLabels, as in the app): off stands, like stand names", () => {
  it.each([
    ['drawn', undefined],
    ['a button', () => {}],
  ])('moves off a stand on its spot, as %s', (_, onZoneSelect) => {
    const before = draw([SOUTH], onZoneSelect);
    const free = before.centreY!;
    before.unmount();
    const { centreY, stand } = draw([SOUTH, ON_NAME], onZoneSelect);
    const [, y] = stand(ON_NAME.name);
    // Where it would have been, it sits on the stand's 48 px target.
    expect(Math.abs(free - y)).toBeLessThan(sizes.minTapTarget / 2 + LABEL_HEIGHT / 2);
    // Here there is room below the stand, so it moves (where there is none it hides).
    expect(centreY).not.toBeNull();
    expect(centreY).not.toBeCloseTo(free, 0);
    expect(Math.abs(centreY! - y)).toBeGreaterThanOrEqual(
      sizes.minTapTarget / 2 + LABEL_HEIGHT / 2,
    );
    expect(Math.abs(centreY! - free)).toBeLessThanOrEqual(mapChrome.labels.zone.maxShift);
  });

  it("draws zone names like stand names (no box, the map style's ink on its halo), letter-spaced", () => {
    draw([SOUTH]);
    const zone = document.querySelector(slot('zoneLabel'))!;
    const stand = drawStands(1000, 600)[0]!.querySelector(slot('standLabel'))!;
    // One halo for both (haloText: the map style's ink over its halo, paint-order stroke).
    for (const label of [zone, stand])
      for (const name of haloText.split(' ')) expect(label.classList).toContain(name);
    // A zone's name is the letter-spaced zone style, a stand's the map label style.
    expect(zone.classList).toContain('text-zone-label');
    expect(stand.classList).toContain('text-map-label');
    expect(mapChrome.labels.zone.letterSpacing).toBe(0.06);
  });
});
