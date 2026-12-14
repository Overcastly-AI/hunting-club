// The club map: what it fits, its stand labels by the label zoom, when it says it has settled, and
// the club's map pack. Close stands: clubMapStandGroups.test.tsx; zone names: clubMapZoneNames.
import { BASEMAPS, CLUB_PACK_SOURCE, mapPackPath } from '@huntclub/shared';
import { SAMPLE_PACK } from '@huntclub/shared/sample';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { mapChrome, PLATE_EDGE_ROOM } from '@huntclub/design';
import { ClubMap } from '../map/ClubMap';
import { FIT_PADDING } from '../map/clubMapLayout';
import { PACK_UNREADABLE } from '../map/MapControls';
import { SAMPLE_PLAN } from '../map/sampleProperty';
import { translateOf } from '../testing/mapPointer';
import { slot } from '../map/slots';
import { fetchRangeReader } from '@huntclub/pmtiles/reader';
import { packProtocol, packTiles } from '../map/packProtocol';
import { groundLoaded, isClubLayer, liveGround, styleTiles } from '../testing/fakeGround';
import { packTileUrl } from '../testing/packArchive';
import { creditOf, shownCredit } from '../testing/credit';
import { drawStands, EAST, WEST } from '../testing/clubMap';
import { laidOutAs } from '../testing/mapChrome';

afterEach(() => vi.restoreAllMocks());

/** A stand's marker centre, where MapLibre pins it. */
const markerAt = translateOf;

describe('the club map: fitting and stand labels', () => {
  it('fits what it draws to its bounds with 48 px of padding', () => {
    expect(FIT_PADDING).toBe(48);
    const [west, east] = drawStands(1000, 600).map(markerAt);
    // East-west is the tighter side here: the two stands sit exactly on the padding.
    expect(west![0]).toBeCloseTo(FIT_PADDING, 0);
    expect(east![0]).toBeCloseTo(1000 - FIT_PADDING, 0);
    for (const [, y] of [west!, east!]) {
      expect(y).toBeGreaterThanOrEqual(FIT_PADDING - 0.5);
      expect(y).toBeLessThanOrEqual(600 - FIT_PADDING + 0.5);
    }
  });

  it('puts a label to the left of its stand where the right would cross the edge', () => {
    const [west, east] = drawStands(1000, 600);
    const { marker, standGap: gap, text } = mapChrome.labels;
    // No box: the name alone, 10 px from the 28 px marker's edge (past its halo).
    expect(west!.querySelector(`${slot('standLabel')} rect`)).toBeNull();
    const right = west!.querySelector(`${slot('standLabel')}[data-side="right"]`)!;
    expect(Number(right.getAttribute('x'))).toBeCloseTo(marker / 2 + gap + text.halo, 1);
    expect(Number(west!.querySelector(slot('standBox'))!.getAttribute('width'))).toBe(marker);
    // The flipped label ends left of the marker, inside the map.
    const left = east!.querySelector(`${slot('standLabel')}[data-side="left"]`)!;
    const x = Number(left.getAttribute('x')) - text.halo;
    const width = Number(left.getAttribute('data-width'));
    expect(x + width).toBeCloseTo(-(marker / 2 + gap), 1);
    expect(markerAt(east!)[0] + x).toBeGreaterThanOrEqual(PLATE_EDGE_ROOM);
  });

  it('caps every stand label at 140 px, cutting a long name, within the 32 px label height', () => {
    const stands = drawStands(1000, 600);
    for (const stand of stands) {
      const label = stand.querySelector(slot('standLabel'))!;
      expect(Number(label.getAttribute('data-width'))).toBeLessThanOrEqual(
        mapChrome.labels.maxWidth,
      );
    }
    expect(mapChrome.labels.text.size + 2 * mapChrome.labels.text.halo).toBeLessThanOrEqual(
      mapChrome.labels.maxHeight,
    );
    const names = stands.map((s) => s.querySelector(slot('standLabel'))!.textContent);
    expect(names[0]).toBe(WEST.name);
    expect(names[1]).toMatch(/^East Ridge .*…$/);
  });
});

describe('the club map: the label zoom', () => {
  it('collapses stand and zone names to icons below the label zoom', () => {
    laidOutAs(160, 120);
    render(<ClubMap {...SAMPLE_PLAN} label="Narrow" />);
    const map = screen.getByRole('img', { name: 'Narrow' });
    // The whole property on a thumbnail of a map is below the label zoom: icons only.
    expect(Number(map.getAttribute('data-zoom'))).toBeLessThan(mapChrome.labels.minZoom);
    expect(map.querySelectorAll(slot('stand'))).toHaveLength(SAMPLE_PLAN.stands.length);
    expect(map.querySelectorAll(slot('standLabel'))).toHaveLength(0);
    expect(map.querySelectorAll(slot('zoneLabel'))).toHaveLength(0);
  });

  it('hides stand names below the label zoom and shows them from it, as the map zooms', () => {
    laidOutAs(1000, 600);
    render(<ClubMap zones={[]} stands={[WEST, EAST]} label="Zooming" interactive />);
    const map = screen.getByRole('application', { name: /^Zooming/ });
    const zoom = () => Number(map.getAttribute('data-zoom'));
    const names = () => map.querySelectorAll(slot('standLabel')).length;
    const key = (k: string) => fireEvent.keyDown(map, { key: k });
    // Out until below the label zoom, then in, a level at a time, checking each side of it.
    while (zoom() >= mapChrome.labels.minZoom) key('-');
    for (let i = 0; i < 6; i++) {
      expect(names()).toBe(zoom() < mapChrome.labels.minZoom ? 0 : 2);
      key('+');
    }
    expect(zoom()).toBeGreaterThanOrEqual(mapChrome.labels.minZoom);
    expect(names()).toBe(2);
    while (zoom() >= mapChrome.labels.minZoom) key('-');
    expect(names()).toBe(0);
  });

  it('small maps beside a list (compact) leave every name to the list', () => {
    laidOutAs(1000, 600);
    render(<ClubMap {...SAMPLE_PLAN} compact label="Inset" />);
    const map = screen.getByRole('img', { name: 'Inset' });
    expect(map.querySelectorAll(slot('standLabel'))).toHaveLength(0);
    expect(map.querySelectorAll(slot('zoneLabel'))).toHaveLength(0);
  });
});

describe('the club map: settling', () => {
  it('says it has settled (data-settled) only once the focus asked for has moved it', () => {
    laidOutAs(1000, 600);
    const map = (focus: Parameters<typeof ClubMap>[0]['focus']) => (
      <ClubMap zones={[]} stands={[WEST, EAST]} label="Settling" interactive focus={focus} />
    );
    const { rerender } = render(map(null));
    const ground = screen.getByRole('application', { name: /^Settling/ });
    const settled = () => ground.getAttribute('data-settled');
    const west = () => markerAt(ground.querySelector(slot('stand'))!);
    expect(settled()).toBe('true');
    // A focus waiting for its plate (top 0) has not moved the map yet: not settled.
    const at: [number, number] = [WEST.lon, WEST.lat];
    rerender(map({ key: 'west', at, top: 0 }));
    expect(settled()).toBe('false');
    expect(west()[0]).toBeCloseTo(FIT_PADDING, 0);
    // Then it centres West Ladder (across the middle) and has settled.
    rerender(map({ key: 'west', at, top: FIT_PADDING }));
    expect(west()[0]).toBeCloseTo(500, 0);
    expect(settled()).toBe('true');
    // Cleared and asked again with the same key (a row picked again): it waits and moves again.
    rerender(map(null));
    rerender(map({ key: 'west', at, top: 0 }));
    expect(settled()).toBe('false');
  });
});

describe('the club map: its map pack', () => {
  it("draws the club's map pack under the plan with MapLibre, with its credit", async () => {
    laidOutAs(1000, 600);
    const { rerender } = render(<ClubMap {...SAMPLE_PLAN} label="Plan" />);
    const map = () => screen.getByRole('img', { name: 'Plan' });
    const ground = await groundLoaded();
    // No layers and no pack: the plain ground and the club over it, nothing read from any host.
    expect(ground.style.layers[0]!.id).toBe('ground');
    expect(ground.style.layers.slice(1).every(isClubLayer)).toBe(true);
    expect(Object.values(styleTiles(ground.style)).flat()).toEqual([]);
    const credit = () => shownCredit(map().closest(slot('map'))!);
    expect(credit()).toBeNull();
    rerender(<ClubMap {...SAMPLE_PLAN} label="Plan" packs={[SAMPLE_PACK]} />);
    expect(styleTiles(liveGround()!.style)[CLUB_PACK_SOURCE]).toEqual(
      packTiles(mapPackPath(SAMPLE_PACK)),
    );
    expect(credit()).toEqual(creditOf(null, BASEMAPS.aerial, 'full'));
    // MapLibre looks where the plan does (its zoom a level under the plan's tile zoom).
    const zoom = Number(map().getAttribute('data-zoom'));
    expect(liveGround()!.camera.zoom).toBeCloseTo(zoom - 1, 1);
    // MapLibre's picture is the ground, under everything else, and takes no taps here.
    const box = map().closest(slot('map'))!;
    expect(box.firstElementChild).toBe(map());
    expect(map().firstElementChild!.matches(slot('basemap'))).toBe(true);
    expect(map().getAttribute('tabindex')).toBeNull();
  });

  it("says it couldn't load a pack whose archive is missing, and draws the map without it", async () => {
    laidOutAs(1000, 600);
    render(<ClubMap {...SAMPLE_PLAN} label="Plan" packs={[SAMPLE_PACK]} interactive />);
    await groundLoaded();
    expect(liveGround()!.style.sources[CLUB_PACK_SOURCE]).toBeDefined();
    expect(screen.queryByText(PACK_UNREADABLE)).toBeNull();
    // A missing archive: a 404, as CloudFront (and scripts/kitServer.ts) answer for it.
    const tile = packProtocol({
      read: (path) => fetchRangeReader(path, async () => new Response(null, { status: 404 })),
    });
    await act(async () => {
      await expect(tile({ url: packTileUrl(SAMPLE_PACK, 15, 1, 1) })).rejects.toThrow(
        'map pack request failed (404)',
      );
    });
    const note = screen.getByRole('status');
    expect(note.textContent).toBe(PACK_UNREADABLE);
    expect(note.matches(slot('packNote'))).toBe(true);
    expect(liveGround()!.style.sources[CLUB_PACK_SOURCE]).toBeUndefined();
  });
});
