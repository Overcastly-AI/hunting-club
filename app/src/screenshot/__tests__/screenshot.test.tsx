// The dev-only screenshot mode (src/screenshot) and its shot list: off unless a dev bundle is
// built with EXPO_PUBLIC_SCREENSHOT_MODE=1, kept out of every other file, and its stand-in radio
// fills Check In and Chat with the sample club.
import { BASEMAPS, hasClubFeatures, polygonBounds, zoneOccupiedLabel } from '@huntclub/shared';
import { SAMPLE_CLUB_ID, SAMPLE_PACK_ID, SAMPLE_PROPERTY } from '@huntclub/shared/sample';
import { render, screen } from '@testing-library/react-native';
import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { SRC, sourceFiles } from '../../test-utils/sourceFiles';
import { screenshotMode } from '../index';
import { entitlementOf } from '../../club/entitlement';
import { loadClubMapPacks } from '../../club/mapPacks';
import { baseOf, DEFAULT_BASEMAP_LAYER } from '../../map/basemaps';
import { zoneOccupancy } from '../../map/clubGround';
import { buildMapData } from '../../map/meshMapData';
import { saveClubSnapshot } from '../../club/clubSnapshot';
import { loadClubPlan, loadClubs } from '../../club/store';
import { migrate } from '../../db/migrate';
import { migrations } from '../../db/migrations';
import { createTestDatabase } from '../../test-utils/nodeSqlite';
import { ClubSection } from '../../club/ClubSection';
import { clubCopy } from '../../club/copy';
import { clubWrapper } from '../../test-utils/clubFixture';
import { fixClock, NO_CLUB_SERVICE, saveSamplePack, screenshotClubServices } from '../mode';
import {
  SCREENSHOT_CLUB,
  SCREENSHOT_DM,
  SCREENSHOT_GROUND,
  SCREENSHOT_HERE,
  SCREENSHOT_NOW,
  screenshotClubSnapshot,
} from '../sample';
import {
  SCREENSHOT_ZONE_ONLY,
  screenshotBoard,
  screenshotMapData,
  screenshotZoneOnlyMapData,
} from '../sampleRadio';
import { MAP_SHOTS } from '../shotStates';

jest.mock(
  '@maplibre/maplibre-react-native',
  () => jest.requireActual('../../test-utils/fakeMapLibre').fakeMapLibreModule,
);
jest.mock('expo-router', () => ({ router: { push: jest.fn(), navigate: jest.fn() } }));

describe('screenshot mode', () => {
  it('is off unless the bundle was built with EXPO_PUBLIC_SCREENSHOT_MODE=1', () => {
    expect(process.env.EXPO_PUBLIC_SCREENSHOT_MODE).toBeUndefined();
    expect(screenshotMode).toBeNull();
  });

  it('is reached only through the guarded entry, so release bundles drop it', () => {
    const dir = join(SRC, 'screenshot');
    const outside = sourceFiles(SRC, /\.tsx?$/, [dir]).filter((file) =>
      /from '[./]*screenshot\/(mode|sample|shots)'/.test(readFileSync(file, 'utf8')),
    );
    expect(outside.map((file) => relative(SRC, file))).toEqual([]);
    const entry = readFileSync(join(dir, 'index.ts'), 'utf8');
    expect(entry).toMatch(/__DEV__ && process\.env\.EXPO_PUBLIC_SCREENSHOT_MODE === '1'/);
    expect(entry).not.toMatch(/^import (?!type).*'\.\/mode'/m);
  });

  it('moves the clock to the fixed day and puts it back', () => {
    const restore = fixClock();
    try {
      expect(Math.abs(Date.now() - SCREENSHOT_NOW)).toBeLessThan(1_000);
    } finally {
      restore();
    }
    expect(Math.abs(Date.now() - SCREENSHOT_NOW)).toBeGreaterThan(1_000);
  });
});

const [west, south, east, north] = polygonBounds(SAMPLE_PROPERTY.boundary);
const inside = (p: { lat: number; lon: number }) =>
  p.lon >= west && p.lon <= east && p.lat >= south && p.lat <= north;

describe('the sample club', () => {
  it('puts three radios on the map, each hunter and the open stand on the property', () => {
    const data = screenshotMapData(SCREENSHOT_NOW);
    expect(data.mesh).toMatchObject({ radioConnected: true, radioCount: 3 });
    expect(data.hunters).toHaveLength(3);
    expect(data.openStands.map((s) => s.name)).toEqual(['Big Oak Ladder']);
    for (const p of [...data.hunters, ...data.openStands]) expect(inside(p.position)).toBe(true);
    expect(inside(SCREENSHOT_HERE)).toBe(true);
  });

  it('is saved on the phone as a synced club with this hunter as its admin, features open', async () => {
    const db = createTestDatabase();
    await migrate(db, migrations);
    // Saved at every start: the same club, not a second one.
    await saveClubSnapshot(db, screenshotClubSnapshot(), SCREENSHOT_NOW);
    await saveClubSnapshot(db, screenshotClubSnapshot(), SCREENSHOT_NOW);
    const clubs = await loadClubs(db, screenshotClubServices().entitlementKeys);
    expect(clubs).toHaveLength(1);
    const [club] = clubs as [(typeof clubs)[number]];
    expect(club).toMatchObject({ name: SAMPLE_PROPERTY.name, role: 'admin' });
    expect(hasClubFeatures(entitlementOf(club), SCREENSHOT_NOW)).toBe(true);
    const plan = await loadClubPlan(db, club.id);
    expect(plan.properties.map((p) => p.boundary)).toEqual([SAMPLE_PROPERTY.boundary]);
    expect(plan.zones.map((a) => a.name).sort()).toEqual(
      Object.values(SAMPLE_PROPERTY.zones)
        .map((a) => a.name)
        .sort(),
    );
    expect(plan.stands.map((s) => s.name)).toEqual(
      SCREENSHOT_CLUB.stands.map((s) => s.name).sort(),
    );
  });

  it('signs its admin in with no club service: the Club tab offers Sign out, never Sign in', async () => {
    const services = screenshotClubServices();
    expect(await services.session.isSignedIn()).toBe(true);
    await expect(services.api!.listMyClubs()).rejects.toThrow(NO_CLUB_SERVICE);
    const { db, wrap } = await clubWrapper(services, () => SCREENSHOT_NOW);
    await saveClubSnapshot(db, screenshotClubSnapshot(), SCREENSHOT_NOW);
    await render(wrap(<ClubSection now={() => SCREENSHOT_NOW} />));
    expect(await screen.findByText(clubCopy.section.signOut)).toBeTruthy();
    expect(screen.getByRole('header', { name: SAMPLE_PROPERTY.name })).toBeTruthy();
    expect(screen.getByText(clubCopy.section.role.admin)).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Edit club map/ })).toBeTruthy();
    expect(screen.queryByText(clubCopy.section.signIn)).toBeNull();
    // The offline sync left the synced club as it was.
    expect((await loadClubs(db)).map((c) => c.role)).toEqual(['admin']);
  });
});

describe('the sample club', () => {
  it("gives the board's radio the map's three hunters, checked in where the map puts them, and its open stands", () => {
    const board = screenshotBoard(SCREENSHOT_NOW);
    const fromRadio = buildMapData(
      {
        myNodeNum: board.myNodeNum,
        radioConnected: true,
        nodes: board.nodes,
        checkIns: board.checkIns,
        stands: board.stands,
      },
      board.names,
      SCREENSHOT_NOW,
    );
    const placeOf = ({ hunters }: { hunters: readonly { id: string; place: unknown }[] }) =>
      Object.fromEntries(hunters.map((h) => [h.id, h.place]));
    expect(placeOf(fromRadio)).toEqual(placeOf(screenshotMapData(SCREENSHOT_NOW)));
    expect(fromRadio.mesh.radioCount).toBe(3);
    expect(fromRadio.openStands).toEqual(screenshotMapData(SCREENSHOT_NOW).openStands);
  });

  it("saves the sample pack as the club's map pack for the map's basemap, only when the archive is there", async () => {
    const db = createTestDatabase();
    await migrate(db, migrations);
    const missing = { exists: false, size: 0 };
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    await saveSamplePack(db, missing);
    expect(warn).toHaveBeenCalledWith('Screenshot mode: no sample map pack saved');
    warn.mockRestore();
    expect(await loadClubMapPacks(db)).toEqual([]);
    const archive = { exists: true, size: 1_989_147 };
    // Saved at every start: the same pack, once.
    await saveSamplePack(db, archive);
    await saveSamplePack(db, archive);
    const packs = await loadClubMapPacks(db);
    expect(packs).toEqual([
      expect.objectContaining({
        clubId: SAMPLE_CLUB_ID,
        packId: SAMPLE_PACK_ID,
        source: BASEMAPS[baseOf(DEFAULT_BASEMAP_LAYER)].source,
        sizeBytes: archive.size,
      }),
    ]);
  });
});

describe('the sample club', () => {
  it('under Zone only lists Dale by his zone, never as a dot, and shades his zone as occupied', () => {
    const data = screenshotZoneOnlyMapData(SCREENSHOT_NOW);
    expect(data.hunters.map((h) => h.displayName)).toEqual(['Ruth K.', 'Sam L.']);
    expect(data.zoneOnly).toEqual([
      expect.objectContaining({
        id: String(SCREENSHOT_DM.node),
        displayName: SCREENSHOT_DM.name,
        where: SCREENSHOT_ZONE_ONLY.hunter.zone,
      }),
    ]);
    // His zone-only CheckIn names no stand, but his zone is occupied, so Creek Stand (in it) is
    // taken, as in the app; under Exact his check-in names it, so it is taken by name.
    const open = (d: { openStands: readonly { name: string }[] }) =>
      d.openStands.map((s) => s.name);
    expect(open(data)).toEqual(['Big Oak Ladder']);
    expect(open(screenshotMapData(SCREENSHOT_NOW))).toEqual(['Big Oak Ladder']);
    // The shot frames his occupied zone (its wash and label) above the half sheet.
    const zone = SCREENSHOT_GROUND.zones.find((z) => z.name === SCREENSHOT_ZONE_ONLY.hunter.zone)!;
    expect(MAP_SHOTS['zone-only'].state.frame).toEqual(polygonBounds(zone.boundary));
    const { occupied, zones } = zoneOccupancy(SCREENSHOT_GROUND.zones, data.zoneOnly ?? []);
    expect([...occupied]).toHaveLength(1);
    expect(zones.map((z) => z.name)).toContain(
      zoneOccupiedLabel(SCREENSHOT_ZONE_ONLY.hunter.zone, [SCREENSHOT_ZONE_ONLY.hunter.name]),
    );
    // The exact map is as it was: nobody by zone, Dale a dot.
    expect(screenshotMapData(SCREENSHOT_NOW).zoneOnly).toBeUndefined();
  });

  it('offers only open stands at check-in (Field Blind is closed)', () => {
    const active = SAMPLE_PROPERTY.stands.filter((s) => s.active).map((s) => s.name);
    expect(SCREENSHOT_CLUB.stands.map((s) => s.name)).toEqual(active);
    expect(active).not.toContain('Field Blind');
  });
});
