// Which labels show: chromePinned, visibleLabels and the side a plate takes (plateSide).
import {
  chromePinned,
  mapChrome,
  PLATE_EDGE_ROOM,
  plateSide,
  rectsOverlap,
  visibleLabels,
} from '../../src/mapChrome';
import { rect } from './helpers/mapChrome';

describe('chromePinned', () => {
  const overdueAt = Date.UTC(2026, 10, 28, 23, 8);

  const minutes = (n: number) => n * 60 * 1000;

  it('pins during an alert and while the mesh is quiet', () => {
    expect(chromePinned({ now: 0, alertActive: true })).toBe(true);
    expect(chromePinned({ now: 0, meshQuiet: true })).toBe(true);
    expect(chromePinned({ now: 0 })).toBe(false);
  });

  it('pins from 30 minutes before the overdue time until it passes', () => {
    expect(chromePinned({ now: overdueAt - minutes(31), overdueAt })).toBe(false);
    expect(chromePinned({ now: overdueAt - minutes(30), overdueAt })).toBe(true);
    expect(chromePinned({ now: overdueAt, overdueAt })).toBe(true);
    expect(chromePinned({ now: overdueAt + 1, overdueAt })).toBe(false);
    expect(chromePinned({ now: overdueAt, overdueAt: undefined })).toBe(false);
  });
});

describe('visibleLabels', () => {
  const marker = (x: number, y: number) => rect(x - 24, y - 24, 48, 48);

  const label = (x: number, y: number) => rect(x + 25, y - 14, 120, 28);

  const at = (id: string, x: number, y: number) => ({
    id,
    marker: marker(x, y),
    label: label(x, y),
  });

  const deep = mapChrome.labels.minZoom;

  it('shows no labels below the zoom threshold, except the selected one', () => {
    const stands = [at('a', 100, 100), at('b', 400, 400)];
    expect([...visibleLabels(stands, deep - 1)]).toEqual([]);
    expect([...visibleLabels(stands, deep - 1, 'b')]).toEqual(['b']);
    expect([...visibleLabels(stands, deep)].sort()).toEqual(['a', 'b']);
  });

  it('drops a label that would overlap another label or marker, keeping the selected one', () => {
    // b sits just right of a: a's label would cover b's marker.
    const stands = [at('a', 100, 100), at('b', 200, 100), at('c', 100, 300)];
    expect([...visibleLabels(stands, deep)].sort()).toEqual(['b', 'c']);
    expect([...visibleLabels(stands, deep, 'a')].sort()).toEqual(['a', 'c']);
  });

  it('knows touching rects do not overlap', () => {
    expect(rectsOverlap(rect(0, 0, 10, 10), rect(10, 0, 10, 10))).toBe(false);
    expect(rectsOverlap(rect(0, 0, 10, 10), rect(9, 9, 10, 10))).toBe(true);
  });
});

describe('plateSide', () => {
  it('is right unless that crosses the edge and the left fits; then the side with more room', () => {
    expect(plateSide(100, 25, 120, 1000)).toBe('right');
    expect(plateSide(900, 25, 120, 1000)).toBe('left');
    // Exactly at the edge room still fits on the right.
    expect(plateSide(1000 - PLATE_EDGE_ROOM - 145, 25, 120, 1000)).toBe('right');
    // Too wide for either side of a narrow map.
    expect(plateSide(60, 25, 300, 200)).toBe('right');
    expect(plateSide(150, 25, 300, 200)).toBe('left');
  });
});
