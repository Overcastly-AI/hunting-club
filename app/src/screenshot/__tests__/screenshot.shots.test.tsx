// The screenshot shot list: files, frames, themes, devices, and the map state each shot opens on.
import { IPHONE_15_SCREEN, isShortWindow } from '@huntclub/design';
import { URL_SCHEME } from '@huntclub/shared/app';
import { SAMPLE_CLUB_ID, SAMPLE_PROPERTY } from '@huntclub/shared/sample';
import { act, render, screen } from '@testing-library/react-native';
import { Linking, Text } from 'react-native';

import { withOccupancy } from '../../checkin/occupancy';
import { migrate } from '../../db/migrate';
import { migrations } from '../../db/migrations';
import { createTestDatabase } from '../../test-utils/nodeSqlite';
import { ThemeProvider, useThemeName } from '../../theme';
import { useAppThemeFromLinks } from '../mode';
import { standInCheckIn } from '../standIns';
import { SCREENSHOT_CHECK_IN_STAND, SCREENSHOT_DM } from '../sample';
import { SCREENSHOT_ZONE_ONLY } from '../sampleRadio';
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
import { EDITOR_SHOTS, editorShotOpening, mapShotState } from '../shotStates';

jest.mock(
  '@maplibre/maplibre-react-native',
  () => jest.requireActual('../../test-utils/fakeMapLibre').fakeMapLibreModule,
);
jest.mock('expo-router', () => ({ router: { push: jest.fn(), navigate: jest.fn() } }));

const dpOf = (px: number, density: number) => (px * 160) / density;

/** Shots every run must save: each theme, frame and device among them. */
const SOME_SHOT_FILES = [
  'phone-zone-only-390-dark.png',
  'phone-zone-only-390-daylight.png',
  'phone-public-land-390-dark.png',
  'phone-chat-share-menu-390-daylight.png',
  'phone-layers-390-daylight.png',
  'phone-map-pack-390-dark.png',
  'phone-map-pack-390-daylight.png',
  'tablet-board-1280-dark.png',
  'tablet-board-1280-daylight.png',
  'phone-checked-in-390-dark.png',
  'phone-editor-stand-390-daylight.png',
  'phone-map-852-dark.png',
  'phone-sheet-half-852-dark.png',
  'phone-map-390-red.png',
  'phone-check-in-390-red.png',
  'phone-club-390-red.png',
  'phone-advanced-390-red.png',
];

describe('the shots', () => {
  it('are the map states (Log a harvest among them), Chat, Check In, the Club tab, sign-in, the welcome, Pair your radio and the club map editor at 390x844 in dark and daylight, then the map on its side in the dark, opened by deep link', () => {
    expect(dpOf(SCREENSHOT_FRAME.widthPx, SCREENSHOT_FRAME.density)).toBe(390);
    expect(dpOf(SCREENSHOT_FRAME.heightPx, SCREENSHOT_FRAME.density)).toBe(844);
    const files = SCREENSHOT_PASSES.flatMap(({ theme, frame, shots }) =>
      shots.map((shot) => shotFile(shot, theme, frame)),
    );
    expect(new Set(files).size).toBe(files.length);
    expect(files).toHaveLength(26 * 2 + 2 + 7 + 2);
    for (const file of SOME_SHOT_FILES) expect(files).toContain(file);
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
      `${URL_SCHEME}:///onboarding`,
      `${URL_SCHEME}:///pair-radio`,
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
      `${URL_SCHEME}:///check-in?appTheme=red`,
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

/** Each shot's map coverage check, by name ('none' off the map). */
const coverageOf = (shots: (typeof SCREENSHOT_PASSES)[number]['shots']) =>
  Object.fromEntries(shots.map((shot) => [shot.name, 'coverage' in shot ? shot.coverage : 'none']));

describe('the shots', () => {
  it('holds the map at rest, at peek and every editor to the budget, and reports the raised sheet', () => {
    const coverage = coverageOf(SCREENSHOT_PASSES[0]!.shots);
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
      onboarding: 'none',
      'pair-radio': 'none',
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
