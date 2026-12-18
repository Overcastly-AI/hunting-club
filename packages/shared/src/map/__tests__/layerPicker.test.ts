// The layer picker model and the Map data line.

import { BASEMAPS } from '../../tiles/maps';
import {
  APP_ONLY_NOTE,
  DEFAULT_LAYER_CHOICES,
  NEEDS_SIGNAL_BADGE,
  NOT_AVAILABLE_YET_NOTE,
  OFFLINE_BADGE,
  OVERLAY_LAYERS,
  chooseBasemap,
  layerAttribution,
  layerBadge,
  mapAttribution,
  layerPicker,
  switchOverlay,
  chooseMapStyle,
  type LayerChoices,
  MAP_STYLES,
} from '../mapLayers';
import { mapTheme } from '../mapStyleChoice';

const choices: LayerChoices = switchOverlay(
  switchOverlay(DEFAULT_LAYER_CHOICES, 'hunters', true),
  'areas',
  true,
);

const ALL = ['hybrid', 'topo', 'aerial', 'nightScout', 'redLight'];

const badges = (signal: boolean | null, saved: (id: string) => boolean) =>
  Object.fromEntries(
    layerPicker(choices, { surface: 'app', saved, signal }).basemaps.map((b) => [
      b.style.id,
      b.badge?.label ?? null,
    ]),
  );

const nothing = () => false;

const aerialOnly = (id: string) => id === 'aerial';

const everything = () => true;

describe('the layer picker model', () => {
  it('lists the basemaps, then the groups with layers, in order', () => {
    const picker = layerPicker(choices, { surface: 'app' });
    // Every style by name (MAP_STYLES): Night Scout and red light too, Topo's paper.
    expect(picker.basemaps.map((b) => [b.style.label, b.layer.id, b.selected])).toEqual([
      ['Hybrid', 'hybrid', true],
      ['Topo', 'topo', false],
      ['Aerial', 'aerial', false],
      ['Night Scout', 'topo', false],
      ['Red light', 'topo', false],
    ]);
    // Choosing Night Scout rings it alone, and draws Topo in the dark whatever the app's theme.
    const night = chooseMapStyle(choices, 'nightScout');
    expect(night).toMatchObject({ basemap: 'topo', styleTheme: 'dark' });
    expect(
      layerPicker(night, { surface: 'app' }).basemaps.flatMap((b) =>
        b.selected ? [b.style.id] : [],
      ),
    ).toEqual(['nightScout']);
    expect(mapTheme(night.styleTheme, 'light')).toBe('dark');
    // Choosing a basemap again follows the app's theme.
    expect(chooseBasemap(night, 'topo').styleTheme).toBeNull();
    expect(picker.groups.map((g) => [g.label, g.rows.map((r) => r.layer.label)])).toEqual([
      ['Hunting', ['Places and boundaries', 'Public land', 'Roads and trails', 'Water']],
      ['Terrain', ['Contours', 'Hillshade']],
      ['Weather', ['Wind and your scent']],
      ['Club', ['Stands', 'Club zones', 'Hunters checked in']],
    ]);
  });
});

describe('the layer picker model', () => {
  it('shows the opacity control only for an overlay that is on and offers it', () => {
    const rows = layerPicker(choices, { surface: 'app' }).groups.flatMap((g) => g.rows);
    const opacity = Object.fromEntries(rows.map((r) => [r.layer.id, r.opacity]));
    // Hybrid's preset overlays are on, so they offer it.
    expect(opacity).toEqual({
      labels: 'full',
      publicLand: null,
      roads: 'full',
      water: 'full',
      contours: 'full',
      hillshade: 'full',
      scent: null,
      stands: null,
      areas: 'full',
      hunters: null,
    });
    const on = layerPicker(switchOverlay(choices, 'publicLand', true), { surface: 'app' });
    expect(on.groups.flatMap((g) => g.rows).find((r) => r.layer.id === 'publicLand')!.opacity).toBe(
      'medium',
    );
    const off = layerPicker(switchOverlay(choices, 'areas', false), { surface: 'app' });
    expect(off.groups.flatMap((g) => g.rows).find((r) => r.layer.id === 'areas')!.opacity).toBe(
      null,
    );
  });
});

describe('the layer picker model', () => {
  it('badges a basemap Offline only when every basemap it draws is saved', () => {
    const saved = (id: string) => id === 'aerial' || id === 'vectors';
    const badges = layerPicker(choices, { surface: 'app', saved, signal: false }).basemaps.map(
      (b) => b.badge,
    );
    // Hybrid and Topo need the elevation too; the plain aerial is saved.
    expect(badges).toEqual([
      NEEDS_SIGNAL_BADGE,
      NEEDS_SIGNAL_BADGE,
      OFFLINE_BADGE,
      NEEDS_SIGNAL_BADGE,
      NEEDS_SIGNAL_BADGE,
    ]);
    expect(layerBadge(OVERLAY_LAYERS.hunters, false)).toBe(OFFLINE_BADGE);
    // A cached overlay reads Offline once its own tiles are saved; one of our archives (public
    // land) once a club pack's extract of it is.
    const rows = layerPicker(choices, {
      surface: 'app',
      saved: (id) => id === 'dem' || id === 'publicLand',
      signal: false,
    }).groups.flatMap((g) => g.rows);
    const badge = (id: string) => rows.find((r) => r.layer.id === id)!.badge;
    expect([badge('hillshade'), badge('water'), badge('publicLand')]).toEqual([
      OFFLINE_BADGE,
      NEEDS_SIGNAL_BADGE,
      OFFLINE_BADGE,
    ]);
  });

  it('shows no Offline or Needs signal badge on the web, the app keeps them', () => {
    const web = layerPicker(choices, { surface: 'web' });
    expect(web.basemaps.every((b) => b.badge === null)).toBe(true);
    expect(web.groups.flatMap((g) => g.rows).every((r) => r.badge === null)).toBe(true);
    expect(
      layerPicker(choices, { surface: 'web', signal: false }).basemaps.every((b) => !b.badge),
    ).toBe(true);
    expect(layerBadge(OVERLAY_LAYERS.publicLand, false, 'web', false)).toBeNull();
    expect(layerBadge(OVERLAY_LAYERS.publicLand, false, 'app', false)).toBe(NEEDS_SIGNAL_BADGE);
  });
});

describe('the layer picker model', () => {
  // Overcastly Design audit (P0): Needs signal showed on 4 of 5 basemaps in the normal, online
  // state (only the one the club's pack saved said Offline). It applies only with no signal.
  describe('Needs signal on each basemap, by what is saved and whether the phone has signal', () => {
    it('lists the five basemaps', () => {
      expect(MAP_STYLES.map((style) => style.id)).toEqual(ALL);
    });

    it.each([true, null])(
      'with signal %s: none says Needs signal, saved ones say Offline',
      (signal) => {
        expect(badges(signal, nothing)).toEqual(Object.fromEntries(ALL.map((l) => [l, null])));
        expect(badges(signal, aerialOnly)).toEqual({
          hybrid: null,
          topo: null,
          aerial: 'Offline',
          nightScout: null,
          redLight: null,
        });
        expect(badges(signal, everything)).toEqual(
          Object.fromEntries(ALL.map((l) => [l, 'Offline'])),
        );
      },
    );

    it('with no signal: each one not saved says Needs signal, each saved one Offline', () => {
      expect(badges(false, nothing)).toEqual(
        Object.fromEntries(ALL.map((l) => [l, 'Needs signal'])),
      );
      expect(badges(false, aerialOnly)).toEqual({
        hybrid: 'Needs signal',
        topo: 'Needs signal',
        aerial: 'Offline',
        nightScout: 'Needs signal',
        redLight: 'Needs signal',
      });
      expect(badges(false, everything)).toEqual(Object.fromEntries(ALL.map((l) => [l, 'Offline'])));
    });
  });
});

describe('the layer picker model', () => {
  describe('Needs signal on each basemap, by what is saved and whether the phone has signal', () => {
    it('treats the overlays the same way: Needs signal only with no signal', () => {
      const rows = (signal: boolean | null) =>
        layerPicker(choices, { surface: 'app', signal }).groups.flatMap((g) => g.rows);
      const needs = (signal: boolean | null) =>
        rows(signal)
          .filter((r) => r.badge === NEEDS_SIGNAL_BADGE)
          .map((r) => r.layer.id);
      expect(needs(true)).toEqual([]);
      expect(needs(null)).toEqual([]);
      expect(needs(false)).toContain('publicLand');
      // What the phone draws itself says Offline whatever the signal.
      for (const signal of [true, false, null])
        expect(rows(signal).find((r) => r.layer.id === 'hunters')!.badge).toBe(OFFLINE_BADGE);
    });
  });

  it('greys the app-only layers on the web, never hiding them, and leaves them out of Recent', () => {
    const picker = layerPicker(choices, { surface: 'web' });
    const rows = picker.groups.flatMap((g) => g.rows);
    const hunters = rows.find((r) => r.layer.id === 'hunters')!;
    expect(hunters).toMatchObject({ unavailable: APP_ONLY_NOTE, on: false });
    expect(rows.find((r) => r.layer.id === 'stands')!.unavailable).toBeNull();
    expect(picker.recent.map((r) => r.layer.id)).toEqual(['areas']);
    expect(layerPicker(choices, { surface: 'app' }).recent.map((r) => r.layer.id)).toEqual([
      'areas',
      'hunters',
    ]);
  });

  it('says a hosted archive not up yet is not available, app and web, and never draws it', () => {
    const on = switchOverlay(choices, 'contours', true);
    for (const surface of ['app', 'web'] as const) {
      const rows = layerPicker(on, { surface, missing: ['contours'] }).groups.flatMap(
        (g) => g.rows,
      );
      expect(rows.find((r) => r.layer.id === 'contours')).toMatchObject({
        unavailable: NOT_AVAILABLE_YET_NOTE,
        on: false,
      });
      expect(rows.find((r) => r.layer.id === 'publicLand')!.unavailable).toBeNull();
    }
  });
});

describe('the layer picker model', () => {
  it('leaves out layers the map has nothing for, and offers Reset once something changed', () => {
    const picker = layerPicker(choices, { surface: 'app', hidden: ['areas'] });
    expect(picker.groups.flatMap((g) => g.rows).map((r) => r.layer.id)).not.toContain('areas');
    expect(picker.recent.map((r) => r.layer.id)).toEqual(['hunters']);
    expect(picker.canReset).toBe(false);
    expect(layerPicker(chooseBasemap(choices, 'topo'), { surface: 'app' }).canReset).toBe(true);
  });
});

describe('the Map data line', () => {
  it("holds every credit: the layers' and the pack's, the pack's once", () => {
    const topo = chooseBasemap(DEFAULT_LAYER_CHOICES, 'topo');
    expect(mapAttribution(topo)).toBe(layerAttribution(topo));
    expect(mapAttribution(topo, BASEMAPS.topo)).toBe(
      `${layerAttribution(topo)} ${BASEMAPS.topo.attribution}`,
    );
    expect(mapAttribution(DEFAULT_LAYER_CHOICES, BASEMAPS.aerial)).toBe(
      layerAttribution(DEFAULT_LAYER_CHOICES),
    );
  });
});
