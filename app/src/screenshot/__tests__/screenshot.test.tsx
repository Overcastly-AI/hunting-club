// The dev-only screenshot mode (src/screenshot) and its shot list: off unless a dev bundle is
// built with EXPO_PUBLIC_SCREENSHOT_MODE=1, kept out of every other file, and its stand-in radio
// fills Check In and Chat with the sample club.
import { formatCoverage, IPHONE_15_SCREEN, isShortWindow } from '@huntclub/design';
import { hasClubFeatures, polygonBounds, STAND_STATUS_LABELS } from '@huntclub/shared';
import { URL_SCHEME } from '@huntclub/shared/app';
import { SAMPLE_CLUB_ID, SAMPLE_PROPERTY } from '@huntclub/shared/sample';
import { render, screen } from '@testing-library/react-native';
import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { ChatRadioContext } from '../../chat/ChatRadio';
import { ChatScreen, NO_RADIO } from '../../chat/ChatScreen';
import { chatStore } from '../../chat/chatStore';
import { CheckInRadioContext } from '../../checkin/CheckInRadio';
import { CheckInScreen, WHERE_ARE_YOU_HUNTING } from '../../checkin/CheckInScreen';
import { AskForHandSheet } from '../../safety/components/AskForHandSheet';
import { SafetyRadioContext } from '../../safety/SafetyRadio';
import { answerPermissionAlerts } from '../../test-utils/alerts';
import { placePhone } from '../../test-utils/fakeMapLibre';
import { SRC, sourceFiles } from '../../test-utils/sourceFiles';
import { screenshotMode } from '../index';
import { entitlementOf } from '../../club/entitlement';
import { loadClubPlan, loadClubs, saveClubSnapshot } from '../../club/store';
import { migrate } from '../../db/migrate';
import { migrations } from '../../db/migrations';
import { createTestDatabase } from '../../test-utils/nodeSqlite';
import {
  CHROME_TEST_IDS,
  chromeCoverage,
  coverageProblem,
  devClientOnScreen,
  devMenuOpen,
  dumpRects,
  MAP_TEST_ID,
  shotCaption,
} from '../coverage';
import { fixClock, standInChat, standInCheckIn, standInHarvest, standInSafety } from '../mode';
import { shareChoices } from '../../harvest/form';
import {
  SCREENSHOT_CHECK_IN_STAND,
  SCREENSHOT_CLUB,
  SCREENSHOT_HERE,
  SCREENSHOT_NOW,
  screenshotChat,
  screenshotClubSnapshot,
  screenshotMapData,
} from '../sample';
import {
  densityFor,
  EDITOR_SHOTS,
  editorShotOpening,
  MAP_SHOTS,
  mapShotState,
  SCREENSHOT_FRAME,
  SCREENSHOT_LANDSCAPE_FRAME,
  SCREENSHOT_PASSES,
  shotFile,
  shotUrl,
} from '../shots';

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

describe('the sample club', () => {
  const [west, south, east, north] = polygonBounds(SAMPLE_PROPERTY.boundary);
  const inside = (p: { lat: number; lon: number }) =>
    p.lon >= west && p.lon <= east && p.lat >= south && p.lat <= north;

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
    const clubs = await loadClubs(db);
    expect(clubs).toHaveLength(1);
    const [club] = clubs as [(typeof clubs)[number]];
    expect(club).toMatchObject({ name: SAMPLE_PROPERTY.name, role: 'admin' });
    expect(hasClubFeatures(entitlementOf(club), SCREENSHOT_NOW)).toBe(true);
    const plan = await loadClubPlan(db, club.id);
    expect(plan.boundary).toEqual(SAMPLE_PROPERTY.boundary);
    expect(plan.areas.map((a) => a.name).sort()).toEqual(
      Object.values(SAMPLE_PROPERTY.areas)
        .map((a) => a.name)
        .sort(),
    );
    expect(plan.stands.map((s) => s.name)).toEqual(
      SCREENSHOT_CLUB.stands.map((s) => s.name).sort(),
    );
  });

  it('offers only open stands at check-in (Field Blind is closed)', () => {
    const active = SAMPLE_PROPERTY.stands.filter((s) => s.active).map((s) => s.name);
    expect(SCREENSHOT_CLUB.stands.map((s) => s.name)).toEqual(active);
    expect(active).not.toContain('Field Blind');
  });
});

describe('the stand-in radio', () => {
  beforeEach(() => {
    answerPermissionAlerts();
    placePhone(SCREENSHOT_HERE);
  });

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

  it('shows the Whole club thread with no "connect a radio" banner', async () => {
    for (const item of screenshotChat(SCREENSHOT_NOW)) chatStore.add(item);
    await render(
      <ChatRadioContext.Provider value={standInChat(SCREENSHOT_NOW)}>
        <ChatScreen />
      </ChatRadioContext.Provider>,
    );
    expect(await screen.findByText(/Big Oak should be good/)).toBeTruthy();
    expect(screen.getByText(/Two does crossed the creek/)).toBeTruthy();
    expect(screen.queryByText(NO_RADIO)).toBeNull();
  });
});

describe('the shots', () => {
  const dpOf = (px: number, density: number) => (px * 160) / density;

  it('are the map states (Log a harvest among them), Chat, Check In, the Club tab, sign-in and the club map editor at 390x844 in dark and daylight, then the map on its side in the dark, opened by deep link', () => {
    expect(dpOf(SCREENSHOT_FRAME.widthPx, SCREENSHOT_FRAME.density)).toBe(390);
    expect(dpOf(SCREENSHOT_FRAME.heightPx, SCREENSHOT_FRAME.density)).toBe(844);
    const files = SCREENSHOT_PASSES.flatMap(({ theme, frame, shots }) =>
      shots.map((shot) => shotFile(shot, theme, frame)),
    );
    expect(new Set(files).size).toBe(files.length);
    expect(files).toHaveLength(16 * 2 + 2);
    expect(files).toContain('phone-layers-390-daylight.png');
    expect(files).toContain('phone-checked-in-390-dark.png');
    expect(files).toContain('phone-editor-stand-390-daylight.png');
    expect(files).toContain('phone-map-852-dark.png');
    expect(files).toContain('phone-sheet-half-852-dark.png');
    const editor = `${URL_SCHEME}:///club-map?clubId=${SAMPLE_CLUB_ID}&shot=`;
    expect(SCREENSHOT_PASSES[0]!.shots.map(shotUrl)).toEqual([
      `${URL_SCHEME}:///?shot=map`,
      `${URL_SCHEME}:///?shot=checked-in`,
      `${URL_SCHEME}:///?shot=sheet-peek`,
      `${URL_SCHEME}:///?shot=sheet-half`,
      `${URL_SCHEME}:///?shot=sheet-full`,
      `${URL_SCHEME}:///?shot=ask-for-hand`,
      `${URL_SCHEME}:///?shot=layers`,
      `${URL_SCHEME}:///?shot=log-harvest`,
      `${URL_SCHEME}:///chat`,
      `${URL_SCHEME}:///check-in`,
      `${URL_SCHEME}:///party`,
      `${URL_SCHEME}:///sign-in`,
      `${editor}editor`,
      `${editor}editor-line`,
      `${editor}editor-stand`,
      `${editor}editor-area`,
    ]);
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
      'sheet-peek': 'budget',
      'sheet-half': 'report',
      'sheet-full': 'report',
      'ask-for-hand': 'panel',
      layers: 'panel',
      'log-harvest': 'panel',
      chat: 'none',
      'check-in': 'none',
      club: 'none',
      'sign-in': 'none',
      editor: 'budget',
      'editor-line': 'budget',
      'editor-stand': 'budget',
      'editor-area': 'budget',
    });
  });

  it('opens the club map editor on each editor shot, at rest for the first', () => {
    expect(editorShotOpening('editor')).toBeUndefined();
    expect(editorShotOpening('editor-line')).toEqual({ kind: 'line' });
    expect(editorShotOpening('editor-stand')).toEqual({ kind: 'stand' });
    expect(editorShotOpening('editor-area')).toEqual({
      kind: 'area',
      name: SAMPLE_PROPERTY.areas.north.name,
    });
    expect(editorShotOpening('map')).toBeUndefined();
    expect(editorShotOpening(undefined)).toBeUndefined();
    expect(Object.keys(EDITOR_SHOTS)).toHaveLength(4);
  });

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
    expect(mapShotState('map')?.checkedIn).toBeUndefined();
    expect(mapShotState('chat')).toBeUndefined();
  });

  it('offers the Log a harvest shot the club to share with, over the stand-in chat radio', () => {
    const chat = standInChat(SCREENSHOT_NOW);
    const harvest = standInHarvest(chat);
    expect(harvest.audience).toBe('club');
    expect(shareChoices(harvest.audience)).toContain('club');
    expect(harvest.channelOf('party')).toBe(chat.channelOf('party'));
  });

  it('gives every shot a caption', () => {
    for (const { shots } of SCREENSHOT_PASSES)
      for (const shot of shots) expect(shot.caption.length).toBeGreaterThan(0);
    expect(MAP_SHOTS.map.caption).toBe('Map at rest');
  });
});

describe('a shot caption with its chrome coverage', () => {
  // A 1170 x 2532 px screen: the map under the status bar, the chrome over it.
  const node = (id: string, [x0, y0, x1, y1]: number[]) =>
    `<node index="0" text="" resource-id="${id}" class="android.view.ViewGroup" bounds="[${x0},${y0}][${x1},${y1}]" />`;
  const dump = (...nodes: string[]) =>
    `<?xml version='1.0' encoding='UTF-8' standalone='yes' ?><hierarchy rotation="0">${nodes.join('')}</hierarchy>`;
  const map = node(MAP_TEST_ID, [0, 100, 1000, 2100]);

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
    const menu = dump(
      text('Hunt Club Mesh'),
      text('Runtime version: exposdk:58.0.0'),
      text('Go home'),
    );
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
