// The map shots' prepared state, their captions and chrome coverage, and the Expo dev client
// found on screen in a dump.
import { formatCoverage } from '@huntclub/design';
import {
  DEFAULT_LAYER_CHOICES,
  hasClubFeatures,
  yourClubSees,
  zoneOccupiedLabel,
} from '@huntclub/shared';
import { APP_NAME } from '@huntclub/shared/app';
import { SAMPLE_PROPERTY } from '@huntclub/shared/sample';

import { directConversation } from '../../chat/model';
import { createMapDataStore } from '../../map/dataSource';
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
import { mapProps, prepareMapShot, standInMapData } from '../mode';
import { standInChat, standInCheckIn, standInHarvest } from '../standIns';
import { shareTargets } from '../../harvest/form';
import { SCREENSHOT_DM, SCREENSHOT_ENTITLEMENT, SCREENSHOT_NOW, screenshotChat } from '../sample';
import { SCREENSHOT_ZONE_ONLY, screenshotMapData } from '../sampleRadio';
import { RED_LIGHT_SHOTS } from '../shots';
import { SCREENSHOT_FRAME, SCREENSHOT_PASSES } from '../passes';
import { CHAT_SHOTS, chatShotOpening, MAP_SHOTS, mapShotState } from '../shotStates';

jest.mock(
  '@maplibre/maplibre-react-native',
  () => jest.requireActual('../../test-utils/fakeMapLibre').fakeMapLibreModule,
);
jest.mock('expo-router', () => ({ router: { push: jest.fn(), navigate: jest.fn() } }));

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
