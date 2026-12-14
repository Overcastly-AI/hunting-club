import { BASEMAPS, CLUB_PACK_SOURCE, mapPackPath } from '@huntclub/shared';
import { SAMPLE_PACK } from '@huntclub/shared/sample';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import {
  LABEL_HEIGHT,
  mapChrome,
  mapPictures,
  PLATE_EDGE_ROOM,
  sizes,
  STAND_PICKER,
} from '@huntclub/design';
import { zoneLayers } from '@huntclub/shared/clubLayers';
import { ClubMap } from '../map/ClubMap';
import { FIT_PADDING } from '../map/clubMapLayout';
import { PACK_UNREADABLE } from '../map/MapControls';
import { CLUB_LAYER_IDS } from '../map/clubLayers';
import { SAMPLE_PLAN } from '../map/sampleProperty';
import { haloText } from '../map/classes';
import { markerAt as markerOf, stubPointerEvents, translateOf } from '../testing/mapPointer';
import { slot } from '../map/slots';
import { fetchRangeReader } from '@huntclub/pmtiles/reader';
import { packProtocol, packTiles } from '../map/packProtocol';
import { groundLoaded, isClubLayer, liveGround, styleTiles } from '../testing/fakeGround';
import { packTileUrl } from '../testing/packArchive';
import { creditOf, shownCredit } from '../testing/credit';

/** Lays every element out at `width` by `height` (jsdom has no layout). */
function laidOutAt(width: number, height: number) {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    width,
    height,
  } as DOMRect);
}
afterEach(() => vi.restoreAllMocks());

/** A stand's marker centre, where MapLibre pins it. */
const markerAt = translateOf;

/** Stands only (no line or areas), so the stands are the bounds the map fits. */
const WEST = {
  id: 'w',
  name: 'West Ladder',
  type: 'ladder' as const,
  lat: 40,
  lon: -90,
  active: true,
};
const EAST = {
  id: 'e',
  name: 'East Ridge Box Blind',
  type: 'ground_blind' as const,
  lat: 40.004,
  lon: -89.97,
  active: false,
};

function drawStands(width: number, height: number) {
  laidOutAt(width, height);
  render(<ClubMap zones={[]} stands={[WEST, EAST]} label="Stands" />);
  const map = screen.getByRole('img', { name: 'Stands' });
  return [...map.querySelectorAll(slot('stand'))];
}

describe('the club map', () => {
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

  it('collapses stand and zone names to icons below the label zoom', () => {
    laidOutAt(160, 120);
    render(<ClubMap {...SAMPLE_PLAN} label="Narrow" />);
    const map = screen.getByRole('img', { name: 'Narrow' });
    // The whole property on a thumbnail of a map is below the label zoom: icons only.
    expect(Number(map.getAttribute('data-zoom'))).toBeLessThan(mapChrome.labels.minZoom);
    expect(map.querySelectorAll(slot('stand'))).toHaveLength(SAMPLE_PLAN.stands.length);
    expect(map.querySelectorAll(slot('standLabel'))).toHaveLength(0);
    expect(map.querySelectorAll(slot('zoneLabel'))).toHaveLength(0);
  });

  it('says it has settled (data-settled) only once the focus asked for has moved it', () => {
    laidOutAt(1000, 600);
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

  it('hides stand names below the label zoom and shows them from it, as the map zooms', () => {
    laidOutAt(1000, 600);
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

  it('small maps beside a list (compact) leave every name to the list', () => {
    laidOutAt(1000, 600);
    render(<ClubMap {...SAMPLE_PLAN} compact label="Inset" />);
    const map = screen.getByRole('img', { name: 'Inset' });
    expect(map.querySelectorAll(slot('standLabel'))).toHaveLength(0);
    expect(map.querySelectorAll(slot('zoneLabel'))).toHaveLength(0);
  });

  it("draws the club's map pack under the plan with MapLibre, with its credit", async () => {
    laidOutAt(1000, 600);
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
    laidOutAt(1000, 600);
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

describe('stands close together (standGroups, as in the app)', () => {
  // A tap on the map closes the picker: its pointer, with the fields jsdom's drops.
  stubPointerEvents();
  /** Two stands a few metres apart (Big Oak Ladder and Field Blind) and one well away. */
  const OAK = { ...WEST, id: 'oak', name: 'Big Oak Ladder' };
  const BLIND = { ...EAST, id: 'blind', name: 'Field Blind', lon: -89.99995, lat: 40.00003 };
  const FAR = { ...EAST, id: 'far', name: 'Far Ridge', lon: -89.99, lat: 40.006 };

  function draw() {
    laidOutAt(852, 393);
    const onStandSelect = vi.fn();
    render(
      <ClubMap
        zones={[]}
        stands={[OAK, BLIND, FAR]}
        label="Close"
        onStandSelect={onStandSelect}
        interactive
      />,
    );
    const stand = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name},`) });
    return { onStandSelect, stand };
  }

  /** A pointer's click on a stand: the browser focuses it (tabIndex -1), then the click. */
  function tap(element: HTMLElement) {
    element.focus();
    fireEvent.click(element, { detail: 1 });
  }

  const picker = () => screen.queryByRole('dialog', { name: STAND_PICKER.title });

  it('asks which stand on a tap where their 48 px targets overlap, a 48 px row each', () => {
    const { onStandSelect, stand } = draw();
    // Field Blind is drawn over Big Oak Ladder: a tap on either asks.
    tap(stand(BLIND.name));
    expect(onStandSelect).not.toHaveBeenCalled();
    const shown = picker()!;
    const rows = within(shown).getAllByRole('button');
    expect(rows.map((r) => r.textContent)).toEqual([OAK.name, BLIND.name]);
    // A 48 px row each (h-hit), on every pointer.
    for (const row of rows) expect(row.classList.contains('h-hit')).toBe(true);
    expect(document.activeElement).toBe(rows[0]);
    // A dialog over the map: the rest is out of reach while it is open.
    expect(shown.getAttribute('aria-modal')).toBe('true');
    fireEvent.click(rows[0]!);
    expect(onStandSelect).toHaveBeenCalledWith(OAK);
    expect(screen.queryByRole('dialog', { name: STAND_PICKER.title })).toBeNull();
    // Focus goes back to the stand that opened it (audit 2026-12-13), not lost to the page.
    expect(document.activeElement).toBe(stand(BLIND.name));
  });

  it('gives focus back to its stand on Esc and on a tap on the map, and keeps Tab inside', () => {
    const { stand } = draw();
    tap(stand(OAK.name));
    const rows = within(picker()!).getAllByRole('button');
    // Tab from the last row comes round to the first; Shift+Tab from the first, to the last.
    rows.at(-1)!.focus();
    fireEvent.keyDown(rows.at(-1)!, { key: 'Tab' });
    expect(document.activeElement).toBe(rows[0]);
    fireEvent.keyDown(rows[0]!, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(rows.at(-1));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(picker()).toBeNull();
    expect(document.activeElement).toBe(stand(OAK.name));

    tap(stand(OAK.name));
    expect(picker()).not.toBeNull();
    fireEvent.pointerDown(document.querySelector(slot('ground'))!, {
      clientX: 20,
      clientY: 20,
      pointerId: 1,
    });
    expect(picker()).toBeNull();
    expect(document.activeElement).toBe(stand(OAK.name));
  });

  it('closes on Esc, and opens a stand on its own at once', () => {
    const { onStandSelect, stand } = draw();
    fireEvent.click(stand(OAK.name), { detail: 1 });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: STAND_PICKER.title })).toBeNull();
    fireEvent.click(stand(FAR.name), { detail: 1 });
    expect(onStandSelect).toHaveBeenCalledWith(FAR);
    expect(screen.queryByRole('dialog', { name: STAND_PICKER.title })).toBeNull();
  });

  it('opens the stand a key or a screen reader names, with no picker', () => {
    const { onStandSelect, stand } = draw();
    fireEvent.keyDown(stand(OAK.name), { key: 'Enter' });
    expect(onStandSelect).toHaveBeenLastCalledWith(OAK);
    fireEvent.click(stand(BLIND.name), { detail: 0 });
    expect(onStandSelect).toHaveBeenLastCalledWith(BLIND);
    expect(screen.queryByRole('dialog', { name: STAND_PICKER.title })).toBeNull();
  });
});

describe("the club map's zone names (placeMapLabels, as in the app)", () => {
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
    laidOutAt(1000, 600);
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
