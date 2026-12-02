// Where a dragged corner or stand lands: pure, from the map's last view.
import { distanceMeters, metersPerPoint, screenPoint } from '../../../map/geo';
import { draggedTo } from '../useMapDrag';

const frame = {
  view: { center: { lat: 40, lon: -90 }, zoom: 16, bearing: 0 },
  size: { width: 390, height: 844 },
};

it('moves the ground under the finger with the finger', () => {
  const from = { lat: 40.001, lon: -90.001 };
  const to = draggedTo(from, 30, -40, frame);
  const start = screenPoint(from, frame.view, frame.size);
  const end = screenPoint(to, frame.view, frame.size);
  expect(end.x - start.x).toBeCloseTo(30, 6);
  expect(end.y - start.y).toBeCloseTo(-40, 6);
  expect(distanceMeters(from, to)).toBeCloseTo(50 * metersPerPoint(40, 16), 0);
});

it('stays put without a move, and follows a turned map', () => {
  const from = { lat: 40.001, lon: -90.001 };
  const still = draggedTo(from, 0, 0, frame);
  expect(still.lat).toBeCloseTo(from.lat, 9);
  expect(still.lon).toBeCloseTo(from.lon, 9);
  // Turned 90°: a drag up the screen goes east on the ground.
  const turned = { ...frame, view: { ...frame.view, bearing: 90 } };
  const east = draggedTo(from, 0, -50, turned);
  expect(east.lon).toBeGreaterThan(from.lon);
  expect(east.lat).toBeCloseTo(from.lat, 6);
});
