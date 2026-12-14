// The dev-only screenshot mode (src/screenshot) and its shot list: off unless a dev bundle is
// built with EXPO_PUBLIC_SCREENSHOT_MODE=1, kept out of every other file, and its stand-in radio
// fills Check In and Chat with the sample club.
import { formatCoverage, IPHONE_15_SCREEN, isShortWindow } from '@huntclub/design';
import {
  BASEMAPS,
  DEFAULT_LAYER_CHOICES,
  hasClubFeatures,
  polygonBounds,
  STAND_STATUS_LABELS,
  yourClubSees,
  zoneOccupiedLabel,
} from '@huntclub/shared';
import { APP_NAME, URL_SCHEME } from '@huntclub/shared/app';
import { SAMPLE_CLUB_ID, SAMPLE_PACK_ID, SAMPLE_PROPERTY } from '@huntclub/shared/sample';
import { act, render, screen } from '@testing-library/react-native';
import { Linking, Text } from 'react-native';
import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { BoardRadioContext } from '../../board/BoardRadio';
import { BoardScreen } from '../../board/BoardScreen';
import { ChatRadioContext } from '../../chat/ChatRadio';
import { ChatScreen } from '../../chat/ChatScreen';
import { radioCopy } from '../../radio/copy';
import { chatStore } from '../../chat/chatStore';
import { directConversation } from '../../chat/model';
import { shapeCopy } from '../../chat/shapes';
import { CheckInRadioContext } from '../../checkin/CheckInRadio';
import { WHERE_ARE_YOU_HUNTING } from '../../checkin/CheckInHeader';
import { CheckInScreen } from '../../checkin/CheckInScreen';
import { withOccupancy } from '../../checkin/occupancy';
import { AskForHandSheet } from '../../safety/components/AskForHandSheet';
import { SafetyRadioContext } from '../../safety/SafetyRadio';
import { answerPermissionAlerts } from '../../test-utils/alerts';
import { placePhone } from '../../test-utils/fakeMapLibre';
import { SRC, sourceFiles } from '../../test-utils/sourceFiles';
import { screenshotMode } from '../index';
import { ClubEntitlementContext, entitlementOf } from '../../club/entitlement';
import { loadClubMapPacks } from '../../club/mapPacks';
import { baseOf, DEFAULT_BASEMAP_LAYER } from '../../map/basemaps';
import { layersSheetChoices, layersSheetSaving } from '../../test-utils/mapFixtures';
import { LayersSheet } from '../../map/components/LayersSheet';
import { createMapDataStore } from '../../map/dataSource';
import { zoneOccupancy } from '../../map/clubGround';
import { buildMapData } from '../../map/meshMapData';
import { saveClubSnapshot } from '../../club/clubSnapshot';
import { loadClubPlan, loadClubs } from '../../club/store';
import { migrate } from '../../db/migrate';
import { migrations } from '../../db/migrations';
import { createTestDatabase } from '../../test-utils/nodeSqlite';
import { ThemeProvider, useThemeName } from '../../theme';
import {
  CHROME_TEST_IDS,
  chromeCoverage,
  coverageProblem,
  devClientOnScreen,
  devMenuOpen,
  dumpRects,
  MAP_TEST_ID,
  shotCaption,
  textOnScreen,
} from '../coverage';
import { ClubSection } from '../../club/ClubSection';
import { clubCopy } from '../../club/copy';
import { clubWrapper } from '../../test-utils/clubFixture';
import {
  fixClock,
  mapProps,
  NO_CLUB_SERVICE,
  prepareMapShot,
  saveSamplePack,
  screenshotClubServices,
  standInMapData,
  useAppThemeFromLinks,
} from '../mode';
import {
  standInBoard,
  standInChat,
  standInCheckIn,
  standInHarvest,
  standInSafety,
} from '../standIns';
import { shareTargets } from '../../harvest/form';
import {
  SCREENSHOT_CHECK_IN_STAND,
  SCREENSHOT_CLUB,
  SCREENSHOT_DM,
  SCREENSHOT_ENTITLEMENT,
  SCREENSHOT_GROUND,
  SCREENSHOT_HERE,
  SCREENSHOT_NOW,
  screenshotChat,
  screenshotClubSnapshot,
} from '../sample';
import {
  SCREENSHOT_ZONE_ONLY,
  screenshotBoard,
  screenshotMapData,
  screenshotZoneOnlyMapData,
} from '../sampleRadio';
import { RED_LIGHT_SHOTS, TABLET_SHOTS } from '../shots';
import {
  densityFor,
  devicePasses,
  DEVICE_FRAMES,
  SCREENSHOT_FRAME,
  SCREENSHOT_LANDSCAPE_FRAME,
  SCREENSHOT_PASSES,
  SCREENSHOT_TABLET_FRAME,
  appThemeOfLink,
  passShotUrl,
  shotFile,
  shotUrl,
} from '../passes';
import {
  CHAT_SHOTS,
  chatShotOpening,
  EDITOR_SHOTS,
  editorShotOpening,
  MAP_SHOTS,
  mapShotState,
} from '../shotStates';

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

/** The hooks every 'the stand-in radio' group runs. */
function standInRadioHooks() {
  beforeEach(() => {
    answerPermissionAlerts();
    placePhone(SCREENSHOT_HERE);
  });
}

describe('the stand-in radio', () => {
  standInRadioHooks();

  it('fills Check In with the club stands, the open one Available', async () => {
    await render(
      <CheckInRadioContext.Provider value={standInCheckIn()}>
        <CheckInScreen />
      </CheckInRadioContext.Provider>,
    );
    await screen.findByText(WHERE_ARE_YOU_HUNTING);
    await screen.findByRole('radio', { name: /^At a stand/ });
    expect(
      screen.getByRole('radio', {
        name: new RegExp(`^Big Oak Ladder\\. Ladder stand, ${STAND_STATUS_LABELS.open}`, 'i'),
      }),
    ).toBeTruthy();
    expect(screen.getByRole('radio', { name: /^Creek Stand\. Dale B\. is here/ })).toBeDisabled();
  });

  it('opens Ask for a Hand to club members, ready to slide, with no "connect your radio"', async () => {
    await render(
      <SafetyRadioContext.Provider value={standInSafety(standInChat(SCREENSHOT_NOW))}>
        <AskForHandSheet visible onClose={() => undefined} />
      </SafetyRadioContext.Provider>,
    );
    expect(await screen.findByText(/^Pings club members/)).toBeTruthy();
    expect(screen.queryByText(/Connect your radio/)).toBeNull();
  });

  it("fills the clubhouse board from the board's radio: everyone out and the open stand", async () => {
    const restore = fixClock();
    try {
      await render(
        <ClubEntitlementContext.Provider value={SCREENSHOT_ENTITLEMENT}>
          <BoardRadioContext.Provider value={standInBoard(SCREENSHOT_NOW)}>
            <BoardScreen onLeave={() => undefined} />
          </BoardRadioContext.Provider>
        </ClubEntitlementContext.Provider>,
      );
      expect(await screen.findByText(SAMPLE_PROPERTY.name)).toBeTruthy();
      for (const name of ['Dale B.', 'Ruth K.', 'Sam L.'])
        expect(screen.getByText(name)).toBeTruthy();
      expect(screen.getByText(SCREENSHOT_CHECK_IN_STAND.name)).toBeTruthy();
      expect(screen.queryByText(/Board radio not/)).toBeNull();
    } finally {
      restore();
    }
  });
});

describe('the stand-in radio', () => {
  standInRadioHooks();

  it("opens Layers on Saved on this phone with the club's map pack, for the map-pack shot", async () => {
    const db = createTestDatabase();
    await migrate(db, migrations);
    // As the screenshot mode's database: the synced club (its property names the pack), then the pack.
    await saveClubSnapshot(db, screenshotClubSnapshot(), SCREENSHOT_NOW);
    await saveSamplePack(db, { exists: true, size: 1_989_147 });
    const clubPacks = await loadClubMapPacks(db);
    await render(
      <LayersSheet
        visible
        openSaved={mapShotState('map-pack')?.panel === 'savedMaps'}
        {...layersSheetChoices()}
        packs={[]}
        clubPacks={clubPacks}
        progress={{}}
        saving={layersSheetSaving()}
        onClose={jest.fn()}
      />,
    );
    expect(await screen.findByText(MAP_SHOTS['map-pack'].onScreen)).toBeTruthy();
    expect(screen.getByText(/^Downloaded \S+ \d+ · 1\.9 MB$/)).toBeTruthy();
    expect(screen.queryByText(/^Club map:/)).toBeNull();
  });

  it('shows the Whole club thread with no "connect a radio" banner', async () => {
    for (const item of screenshotChat(SCREENSHOT_NOW)) chatStore.add(item);
    await render(
      <ChatRadioContext.Provider value={standInChat(SCREENSHOT_NOW)}>
        <ChatScreen />
      </ChatRadioContext.Provider>,
    );
    expect(await screen.findByText(/Big Oak should be good/)).toBeTruthy();
    expect(screen.getByText(/Two does crossed the creek/)).toBeTruthy();
    // Store screenshots too: sunrise and sunset only, never shooting hours or first/last light.
    expect(screen.queryByText(/shooting|first light|last light/i)).toBeNull();
    expect(screen.queryByText(radioCopy.needsRadio.chat)).toBeNull();
  });
});

describe('the stand-in radio', () => {
  standInRadioHooks();

  it("opens Dale's direct thread for the chat shots: his shared line, and the Share on map menu", async () => {
    for (const item of screenshotChat(SCREENSHOT_NOW)) chatStore.add(item);
    await render(
      <ChatRadioContext.Provider value={standInChat(SCREENSHOT_NOW)}>
        <ChatScreen opening={chatShotOpening('chat-share-menu')} />
      </ChatRadioContext.Provider>,
    );
    expect(await screen.findByText(shapeCopy.pinHere)).toBeTruthy();
    expect(screen.getByText(shapeCopy.line)).toBeTruthy();
    expect(screen.getByText(/Walk in along the creek/)).toBeTruthy();
  });
});

const dpOf = (px: number, density: number) => (px * 160) / density;

describe('the shots', () => {
  it('are the map states (Log a harvest among them), Chat, Check In, the Club tab, sign-in and the club map editor at 390x844 in dark and daylight, then the map on its side in the dark, opened by deep link', () => {
    expect(dpOf(SCREENSHOT_FRAME.widthPx, SCREENSHOT_FRAME.density)).toBe(390);
    expect(dpOf(SCREENSHOT_FRAME.heightPx, SCREENSHOT_FRAME.density)).toBe(844);
    const files = SCREENSHOT_PASSES.flatMap(({ theme, frame, shots }) =>
      shots.map((shot) => shotFile(shot, theme, frame)),
    );
    expect(new Set(files).size).toBe(files.length);
    expect(files).toHaveLength(24 * 2 + 2 + 6 + 2);
    expect(files).toContain('phone-zone-only-390-dark.png');
    expect(files).toContain('phone-zone-only-390-daylight.png');
    expect(files).toContain('phone-public-land-390-dark.png');
    expect(files).toContain('phone-chat-share-menu-390-daylight.png');
    expect(files).toContain('phone-layers-390-daylight.png');
    expect(files).toContain('phone-map-pack-390-dark.png');
    expect(files).toContain('phone-map-pack-390-daylight.png');
    expect(files).toContain('tablet-board-1280-dark.png');
    expect(files).toContain('tablet-board-1280-daylight.png');
    expect(files).toContain('phone-checked-in-390-dark.png');
    expect(files).toContain('phone-editor-stand-390-daylight.png');
    expect(files).toContain('phone-map-852-dark.png');
    expect(files).toContain('phone-sheet-half-852-dark.png');
    expect(files).toContain('phone-map-390-red.png');
    expect(files).toContain('phone-club-390-red.png');
    expect(files).toContain('phone-advanced-390-red.png');
    const editor = `${URL_SCHEME}:///club-map?clubId=${SAMPLE_CLUB_ID}&shot=`;
    expect(SCREENSHOT_PASSES[0]!.shots.map(shotUrl)).toEqual([
      `${URL_SCHEME}:///?shot=map`,
      `${URL_SCHEME}:///?shot=checked-in`,
      `${URL_SCHEME}:///?shot=zone-only`,
      `${URL_SCHEME}:///?shot=sheet-peek`,
      `${URL_SCHEME}:///?shot=sheet-half`,
      `${URL_SCHEME}:///?shot=sheet-full`,
      `${URL_SCHEME}:///?shot=ask-for-hand`,
      `${URL_SCHEME}:///?shot=layers`,
      `${URL_SCHEME}:///?shot=map-pack`,
      `${URL_SCHEME}:///?shot=log-harvest`,
      `${URL_SCHEME}:///?shot=public-land`,
      `${URL_SCHEME}:///?shot=layers-overlays`,
      `${URL_SCHEME}:///?shot=chat-shapes`,
      `${URL_SCHEME}:///chat`,
      `${URL_SCHEME}:///chat?shot=chat-share-menu`,
      `${URL_SCHEME}:///chat?shot=chat-shape`,
      `${URL_SCHEME}:///check-in`,
      `${URL_SCHEME}:///party`,
      `${URL_SCHEME}:///sign-in`,
      `${editor}editor`,
      `${editor}editor-line`,
      `${editor}editor-stand`,
      `${editor}editor-zone`,
      `${editor}editor-search`,
    ]);
  });
});

describe('the shots', () => {
  it('takes the red light pass with the app’s Theme set to Red light by each link, and the others on System', () => {
    const red = SCREENSHOT_PASSES.find((pass) => pass.theme === 'red')!;
    expect(red.frame).toBe(SCREENSHOT_FRAME);
    expect(red.shots).toBe(RED_LIGHT_SHOTS);
    expect(red.shots.map((shot) => passShotUrl(shot, 'red'))).toEqual([
      `${URL_SCHEME}:///?shot=map&appTheme=red`,
      `${URL_SCHEME}:///?shot=checked-in&appTheme=red`,
      `${URL_SCHEME}:///?shot=ask-for-hand&appTheme=red`,
      `${URL_SCHEME}:///?shot=layers&appTheme=red`,
      `${URL_SCHEME}:///party?appTheme=red`,
      `${URL_SCHEME}:///advanced?appTheme=red`,
    ]);
    expect(passShotUrl(TABLET_SHOTS[0], 'daylight')).toBe(`${URL_SCHEME}:///board?appTheme=system`);
    expect(appThemeOfLink(`${URL_SCHEME}:///party?appTheme=red`)).toBe('red');
    expect(appThemeOfLink(`${URL_SCHEME}:///?shot=map&appTheme=system`)).toBe('system');
    expect(appThemeOfLink(`${URL_SCHEME}:///?shot=map`)).toBeUndefined();
    expect(appThemeOfLink(`${URL_SCHEME}:///?appTheme=blue`)).toBeUndefined();
  });

  it('draws the app in red light once a red light pass link comes in, and back on System', async () => {
    const listeners: ((event: { url: string }) => void)[] = [];
    const links = jest.spyOn(Linking, 'addEventListener').mockImplementation((_type, listener) => {
      listeners.push(listener);
      return { remove: jest.fn() };
    });
    function Drawn() {
      useAppThemeFromLinks();
      return <Text>{`drawn ${useThemeName()}`}</Text>;
    }
    const db = createTestDatabase();
    await migrate(db, migrations);
    await render(
      <ThemeProvider db={db}>
        <Drawn />
      </ThemeProvider>,
    );
    // On System: the phone's own appearance (light under jest).
    const system = (await screen.findByText(/^drawn /)).props.children as string;
    expect(system).not.toBe('drawn red');
    const open = (url: string) => act(() => listeners.forEach((listener) => listener({ url })));
    await open(passShotUrl(RED_LIGHT_SHOTS[0], 'red'));
    expect(await screen.findByText('drawn red')).toBeTruthy();
    await open(passShotUrl(RED_LIGHT_SHOTS[0], 'dark'));
    expect(await screen.findByText(system)).toBeTruthy();
    links.mockRestore();
  });
});

describe('the shots', () => {
  it("takes the clubhouse board on a 1280x800 dp landscape tablet, its AVD's own display, in both themes", () => {
    const { widthPx, heightPx, density, widthDp, rotation } = SCREENSHOT_TABLET_FRAME;
    expect([dpOf(widthPx, density), dpOf(heightPx, density), widthDp]).toEqual([1280, 800, 1280]);
    expect(rotation).toBe(0);
    expect(DEVICE_FRAMES.tablet).toBe(SCREENSHOT_TABLET_FRAME);
    expect(DEVICE_FRAMES.phone).toBe(SCREENSHOT_FRAME);
    const tablet = devicePasses('tablet');
    expect(tablet.map((p) => p.theme)).toEqual(['dark', 'daylight']);
    expect(tablet.flatMap((p) => p.shots.map(shotUrl))).toEqual([
      `${URL_SCHEME}:///board`,
      `${URL_SCHEME}:///board`,
    ]);
    expect(devicePasses('phone')).toHaveLength(4);
    expect(TABLET_SHOTS[0].onScreen).toBe(SCREENSHOT_CHECK_IN_STAND.name);
  });

  it('turns the phone on its side as an iPhone 15 on its side, within a dp: a short window', () => {
    const { widthPx, heightPx, density, rotation } = SCREENSHOT_LANDSCAPE_FRAME;
    expect([widthPx, heightPx, rotation]).toEqual([
      SCREENSHOT_FRAME.heightPx,
      SCREENSHOT_FRAME.widthPx,
      1,
    ]);
    const width = dpOf(widthPx, density);
    const height = dpOf(heightPx, density);
    expect(Math.abs(width - IPHONE_15_SCREEN.height)).toBeLessThan(1);
    expect(Math.abs(height - IPHONE_15_SCREEN.width)).toBeLessThan(1);
    expect(isShortWindow(width, height)).toBe(true);
    expect(isShortWindow(390, 844)).toBe(false);
  });

  it('picks the whole density nearest on the worse side', () => {
    expect(densityFor({ widthPx: 2532, heightPx: 1170 }, { width: 852, height: 393 })).toBe(476);
    expect(densityFor({ widthPx: 1170, heightPx: 2532 }, { width: 390, height: 844 })).toBe(480);
  });
});

describe('the shots', () => {
  it('holds the map at rest, at peek and every editor to the budget, and reports the raised sheet', () => {
    const coverage = Object.fromEntries(
      SCREENSHOT_PASSES[0]!.shots.map((shot) => [
        shot.name,
        'coverage' in shot ? shot.coverage : 'none',
      ]),
    );
    expect(coverage).toEqual({
      map: 'budget',
      'checked-in': 'budget',
      'zone-only': 'report',
      'sheet-peek': 'budget',
      'sheet-half': 'report',
      'sheet-full': 'report',
      'ask-for-hand': 'panel',
      layers: 'panel',
      'map-pack': 'panel',
      'log-harvest': 'panel',
      'public-land': 'budget',
      'layers-overlays': 'panel',
      'chat-shapes': 'budget',
      chat: 'none',
      'chat-share-menu': 'none',
      'chat-shape': 'none',
      'check-in': 'none',
      club: 'none',
      'sign-in': 'none',
      editor: 'budget',
      'editor-line': 'budget',
      'editor-stand': 'budget',
      'editor-zone': 'budget',
      'editor-search': 'panel',
    });
  });

  it('opens the club map editor on each editor shot, at rest for the first', () => {
    expect(editorShotOpening('editor')).toBeUndefined();
    expect(editorShotOpening('editor-line')).toEqual({ kind: 'property' });
    expect(editorShotOpening('editor-stand')).toEqual({ kind: 'stand' });
    expect(editorShotOpening('editor-zone')).toEqual({
      kind: 'zone',
      name: SAMPLE_PROPERTY.zones.north.name,
    });
    expect(editorShotOpening('editor-search')).toEqual({ kind: 'search' });
    expect(editorShotOpening('map')).toBeUndefined();
    expect(editorShotOpening(undefined)).toBeUndefined();
    expect(Object.keys(EDITOR_SHOTS)).toHaveLength(5);
  });
});

describe('the shots', () => {
  it('checks the stand-in radio in at the open stand for the checked-in shot only', () => {
    const radio = standInCheckIn();
    const changed = jest.fn();
    radio.checkIns.on('change', changed);
    radio.setCheckedIn(true);
    expect(radio.checkIns.current?.placement).toMatchObject({
      standId: SCREENSHOT_CHECK_IN_STAND.meshId,
    });
    radio.setCheckedIn(false);
    expect(radio.checkIns.current).toBeNull();
    expect(changed).toHaveBeenCalledTimes(2);
    expect(mapShotState('checked-in')).toEqual({ checkedIn: true });
    expect(mapShotState('ask-for-hand')).toEqual({ checkedIn: true, panel: 'askForHand' });
    expect(mapShotState('log-harvest')).toEqual({ checkedIn: true, panel: 'harvest' });
    expect(mapShotState('sheet-half')).toEqual({ detent: 'half' });
    expect(mapShotState('map-pack')).toEqual({ panel: 'savedMaps' });
    expect(mapShotState('map')?.checkedIn).toBeUndefined();
    expect(mapShotState('chat')).toBeUndefined();
  });
});

describe('the shots', () => {
  it('checks the stand-in radio in sharing exact location unless the shot puts the club under Zone only', () => {
    const radio = standInCheckIn();
    const sharing = radio.sharing!;
    // Who is in each stand, by the app's rule (withOccupancy) over the check-ins heard.
    const club = radio.club!;
    const heard = jest.fn();
    club.board.on('change', heard);
    const occupied = () =>
      withOccupancy(club.stands, club.board.all, club.nameOf)
        .filter((st) => st.occupiedBy)
        .map((st) => [st.name, st.occupiedBy]);
    expect(occupied()).toEqual([['Creek Stand', SCREENSHOT_DM.name]]);
    expect(sharing.share).toBeNull();
    radio.setCheckedIn(true);
    expect(sharing.privacy.policy).toBe('exact');
    expect(occupied()).toEqual([['Creek Stand', SCREENSHOT_DM.name]]);
    expect(sharing.share).toBe('exact');
    expect(radio.checkIns.current?.where).toBeUndefined();
    radio.setCheckedIn(true, 'zone');
    expect(sharing.privacy.policy).toBe('zone');
    expect(sharing.share).toBe('zone');
    expect(sharing.policyWaiting).toBe(false);
    expect(sharing.current?.where).toEqual(SCREENSHOT_ZONE_ONLY.where);
    // Dale shares zone only: his check-in names no stand, so Creek Stand is open.
    expect(occupied()).toEqual([]);
    expect(heard).toHaveBeenCalledTimes(2);
    expect(radio.checkIns.current?.placement).toMatchObject({
      standId: SCREENSHOT_CHECK_IN_STAND.meshId,
    });
    radio.setCheckedIn(false);
    expect(sharing.privacy.policy).toBe('exact');
    expect(sharing.share).toBeNull();
  });
});

describe('the shots', () => {
  it('prepares each map shot under its policy, and swaps the map data only for the zone-only shot', () => {
    const store = createMapDataStore();
    const mapData = standInMapData(SCREENSHOT_NOW, store);
    const exact = store.getSnapshot();
    expect(exact).toEqual(screenshotMapData(SCREENSHOT_NOW));
    const radio = standInCheckIn();
    const changed = jest.fn();
    store.subscribe(changed);
    prepareMapShot('checked-in', mapData, radio);
    expect(store.getSnapshot()).toBe(exact);
    expect(changed).not.toHaveBeenCalled();
    expect(radio.sharing!.share).toBe('exact');
    prepareMapShot('zone-only', mapData, radio);
    expect(store.getSnapshot().zoneOnly?.map((h) => h.displayName)).toEqual([SCREENSHOT_DM.name]);
    expect(radio.sharing!.share).toBe('zone');
    prepareMapShot('sheet-peek', mapData, radio);
    expect(store.getSnapshot()).toBe(exact);
    expect(radio.checkIns.current).toBeNull();
    expect(radio.sharing!.privacy.policy).toBe('exact');
  });

  it('turns public land on for its shot, Hybrid with overlays for the Layers one, and puts the chat shapes on the map', () => {
    const publicLand = mapShotState('public-land')?.layers;
    expect(publicLand?.on.publicLand).toBe(true);
    expect(publicLand?.basemap).toBe(DEFAULT_LAYER_CHOICES.basemap);
    const hybrid = mapShotState('layers-overlays');
    expect(hybrid?.panel).toBe('layers');
    expect(hybrid?.layers?.basemap).toBe('hybrid');
    expect(hybrid?.layers?.on.publicLand).toBe(true);
    expect(hybrid?.layers?.on.water).toBe(true);
    expect(mapShotState('chat-shapes')).toEqual({ chatShapes: true });
    expect(mapShotState('map')?.layers).toBeUndefined();
  });

  it("opens Chat on Dale's direct thread for its shots, the Share on map menu open for one", () => {
    expect(chatShotOpening('chat-share-menu')).toEqual({
      peer: SCREENSHOT_DM.node,
      attaching: true,
    });
    expect(chatShotOpening('chat-shape')).toEqual({ peer: SCREENSHOT_DM.node, attaching: false });
    expect(chatShotOpening('map')).toBeUndefined();
    expect(chatShotOpening(undefined)).toBeUndefined();
    expect(Object.keys(CHAT_SHOTS)).toHaveLength(2);
    const shape = screenshotChat(SCREENSHOT_NOW).find((item) => item.kind === 'shape');
    expect(shape?.conversation).toBe(directConversation(SCREENSHOT_DM.node));
  });
});

describe('the shots', () => {
  it('offers the Log a harvest shot the club to share with, over the stand-in chat radio', () => {
    const chat = standInChat(SCREENSHOT_NOW);
    const harvest = standInHarvest(chat);
    expect(harvest.audience).toBe('club');
    // The sample club's plan is on (SCREENSHOT_ENTITLEMENT), so Club is offered.
    expect(
      shareTargets({
        audience: harvest.audience,
        hasParty: false,
        clubPlanOn: hasClubFeatures(SCREENSHOT_ENTITLEMENT, SCREENSHOT_NOW),
      }),
    ).toContain('club');
    expect(harvest.channelOf('party')).toBe(chat.channelOf('party'));
  });

  it('puts the club under Zone only for the zone-only shot only: our zone said, Dale by his zone', () => {
    expect(mapShotState('zone-only')).toEqual({
      checkedIn: true,
      zoneOnly: true,
      detent: 'half',
      frame: SCREENSHOT_ZONE_ONLY.frame,
    });
    for (const name of Object.keys(MAP_SHOTS))
      if (name !== 'zone-only') {
        expect(mapShotState(name)?.zoneOnly).toBeUndefined();
        // Every other map shot goes back to where the map opens: the frame never carries over.
        expect(mapProps(name).frame).toBeNull();
      }
    expect(mapProps('zone-only').frame).toBe(SCREENSHOT_ZONE_ONLY.frame);
    // The words come from the shared rules: the open stand's zone, and Dale's (Creek Stand's).
    expect(SCREENSHOT_ZONE_ONLY.mine).toBe(SAMPLE_PROPERTY.zones.north.name);
    expect(SCREENSHOT_ZONE_ONLY.hunter).toMatchObject({
      node: SCREENSHOT_DM.node,
      name: SCREENSHOT_DM.name,
      zone: SAMPLE_PROPERTY.zones.creek.name,
    });
    // Its check is the map sheet's line in the shared wording, so the two cannot drift.
    expect(MAP_SHOTS['zone-only'].onScreen).toBe(yourClubSees(SCREENSHOT_ZONE_ONLY.mine));
    expect(MAP_SHOTS['zone-only'].caption).toContain(
      zoneOccupiedLabel(SCREENSHOT_ZONE_ONLY.hunter.zone, [SCREENSHOT_ZONE_ONLY.hunter.name]),
    );
  });
});

describe('the shots', () => {
  it('takes the zone-only shot just before another map shot, which puts the club back on Exact', () => {
    for (const { shots } of SCREENSHOT_PASSES) {
      const at = shots.findIndex((shot) => shot.name === 'zone-only');
      if (at < 0) continue;
      const next = shots[at + 1]!;
      expect(next.name in MAP_SHOTS).toBe(true);
      expect(mapShotState(next.name)?.zoneOnly).toBeUndefined();
    }
    expect(RED_LIGHT_SHOTS.map((s) => s.name)).not.toContain('zone-only');
  });

  it('gives every shot a caption', () => {
    for (const { shots } of SCREENSHOT_PASSES)
      for (const shot of shots) expect(shot.caption.length).toBeGreaterThan(0);
    expect(MAP_SHOTS.map.caption).toBe('Map at rest');
  });
});

// A 1170 x 2532 px screen: the map under the status bar, the chrome over it.
const node = (id: string, [x0, y0, x1, y1]: number[]) =>
  `<node index="0" text="" resource-id="${id}" class="android.view.ViewGroup" bounds="[${x0},${y0}][${x1},${y1}]" />`;
const dump = (...nodes: string[]) =>
  `<?xml version='1.0' encoding='UTF-8' standalone='yes' ?><hierarchy rotation="0">${nodes.join('')}</hierarchy>`;
const map = node(MAP_TEST_ID, [0, 100, 1000, 2100]);

describe('a shot caption with its chrome coverage', () => {
  it('reads each testID box from the uiautomator dump', () => {
    expect(dumpRects(dump(map, node('map-chrome-pill', [10, 120, 610, 270])))).toEqual(
      new Map([
        [MAP_TEST_ID, { x: 0, y: 100, width: 1000, height: 2000 }],
        ['map-chrome-pill', { x: 10, y: 120, width: 600, height: 150 }],
      ]),
    );
  });

  it('measures the chrome with the shared measureCoverage, overlaps once', () => {
    const xml = dump(
      map,
      node(CHROME_TEST_IDS[0], [0, 100, 1000, 200]), // 5%
      node(CHROME_TEST_IDS[3], [0, 1900, 1000, 2532]), // 10% (clipped to the map)
      node(CHROME_TEST_IDS[2], [0, 2000, 500, 2100]), // inside the sheet: adds nothing
      node('something-else', [0, 0, 1000, 2532]),
    );
    const report = chromeCoverage(xml, SCREENSHOT_FRAME.widthDp)!;
    expect(report.fraction).toBeCloseTo(0.15, 5);
    expect(shotCaption('Map at rest', 'budget', report)).toBe(
      `Map at rest: chrome covers 15.0% of the map (budget ${formatCoverage(report.budget)})`,
    );
    expect(shotCaption('Sheet half open', 'report', report)).toBe(
      'Sheet half open: chrome covers 15.0% of the map (reported, not budgeted)',
    );
    expect(coverageProblem('budget', report)).toBeNull();
  });

  it("measures the club map editor's pill and sheet", () => {
    const xml = dump(
      map,
      node('edit-pill', [0, 100, 1000, 300]), // 10%
      node('edit-sheet', [0, 1700, 1000, 2100]), // 20%
    );
    expect(chromeCoverage(xml, SCREENSHOT_FRAME.widthDp)!.fraction).toBeCloseTo(0.3, 5);
  });

  it('fails a measured shot with no map layout, or a budgeted one over the budget', () => {
    const over = chromeCoverage(dump(map, node('map-chrome-sheet', [0, 1000, 1000, 2100])), 390)!;
    expect(over.withinBudget).toBe(false);
    expect(coverageProblem('budget', over)).toMatch(/over the 25\.0% budget/);
    expect(coverageProblem('report', over)).toBeNull();
    expect(coverageProblem('budget', null)).toMatch(/not measured/);
    expect(coverageProblem('report', null)).toMatch(/not measured/);
    expect(coverageProblem('panel', null)).toBeNull();
    expect(coverageProblem(undefined, null)).toBeNull();
  });
});

describe('a shot caption with its chrome coverage', () => {
  it("finds a shot's words in the dump only as a whole text", () => {
    const xml = dump(
      `<node text="Club map" resource-id="" bounds="[0,0][10,10]" />`,
      `<node text="Club map · Downloaded Nov 14 · 1.9 MB" resource-id="" bounds="[0,0][10,10]" />`,
    );
    expect(textOnScreen(xml, 'Club map')).toBe(true);
    expect(textOnScreen(xml, 'Club')).toBe(false);
    expect(textOnScreen(dump(), 'Club map')).toBe(false);
  });

  it('says why a panel or a missing layout is not measured, and leaves non-map shots as they are', () => {
    expect(chromeCoverage(dump(node('map-chrome-sheet', [0, 0, 10, 10])), 390)).toBeNull();
    expect(shotCaption('Ask for a Hand open', 'panel', null)).toMatch(
      /not measured \(the panel is a window of its own/,
    );
    expect(shotCaption('Map at rest', 'budget', null)).toMatch(/not measured \(no map layout/);
    expect(shotCaption('Chat', undefined, null)).toBe('Chat');
  });
});

describe('the Expo dev client on screen', () => {
  const text = (value: string) =>
    `<node text="${value}" resource-id="" content-desc="" bounds="[0,0][10,10]" />`;
  const desc = (value: string) =>
    `<node text="" resource-id="" content-desc="${value}" bounds="[0,0][10,10]" />`;
  const dump = (...nodes: string[]) => `<hierarchy rotation="0">${nodes.join('')}</hierarchy>`;

  it('finds its menu (the runtime version, Go home) and its Tools button', () => {
    const menu = dump(text(APP_NAME), text('Runtime version: exposdk:58.0.0'), text('Go home'));
    expect(devClientOnScreen(menu)).toEqual(['Runtime version: exposdk:58.0.0', 'Go home']);
    expect(devMenuOpen(menu)).toBe(true);
    const fab = dump(text('Oak Ridge Hunt Club'), desc('Tools'));
    expect(devClientOnScreen(fab)).toEqual(['Tools button']);
    expect(devMenuOpen(fab)).toBe(false);
  });

  it('finds nothing on the app alone', () => {
    const app = dump(
      text('Oak Ridge Hunt Club'),
      text('Reload map'),
      desc('Layers'),
      text('Sunset 4:38 PM'),
    );
    expect(devClientOnScreen(app)).toEqual([]);
    expect(devMenuOpen(app)).toBe(false);
  });
});
