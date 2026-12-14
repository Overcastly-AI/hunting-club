// Screenshot mode's stand-in radio: Check In, Ask for a Hand, the board, Layers and Chat filled
// with the sample club for the shots.
import { STAND_STATUS_LABELS } from '@huntclub/shared';
import { SAMPLE_PROPERTY } from '@huntclub/shared/sample';
import { render, screen } from '@testing-library/react-native';

import { BoardRadioContext } from '../../board/BoardRadio';
import { BoardScreen } from '../../board/BoardScreen';
import { ChatRadioContext } from '../../chat/ChatRadio';
import { ChatScreen } from '../../chat/ChatScreen';
import { radioCopy } from '../../radio/copy';
import { chatStore } from '../../chat/chatStore';
import { shapeCopy } from '../../chat/shapes';
import { CheckInRadioContext } from '../../checkin/CheckInRadio';
import { WHERE_ARE_YOU_HUNTING } from '../../checkin/CheckInHeader';
import { CheckInScreen } from '../../checkin/CheckInScreen';
import { AskForHandSheet } from '../../safety/components/AskForHandSheet';
import { SafetyRadioContext } from '../../safety/SafetyRadio';
import { answerPermissionAlerts } from '../../test-utils/alerts';
import { placePhone } from '../../test-utils/fakeMapLibre';
import { ClubEntitlementContext } from '../../club/entitlement';
import { loadClubMapPacks } from '../../club/mapPacks';
import { layersSheetChoices, layersSheetSaving } from '../../test-utils/mapFixtures';
import { LayersSheet } from '../../map/components/LayersSheet';
import { saveClubSnapshot } from '../../club/clubSnapshot';
import { migrate } from '../../db/migrate';
import { migrations } from '../../db/migrations';
import { createTestDatabase } from '../../test-utils/nodeSqlite';
import { fixClock, saveSamplePack } from '../mode';
import { standInBoard, standInChat, standInCheckIn, standInSafety } from '../standIns';
import {
  SCREENSHOT_CHECK_IN_STAND,
  SCREENSHOT_ENTITLEMENT,
  SCREENSHOT_HERE,
  SCREENSHOT_NOW,
  screenshotChat,
  screenshotClubSnapshot,
} from '../sample';
import { chatShotOpening, MAP_SHOTS, mapShotState } from '../shotStates';

jest.mock(
  '@maplibre/maplibre-react-native',
  () => jest.requireActual('../../test-utils/fakeMapLibre').fakeMapLibreModule,
);
jest.mock('expo-router', () => ({ router: { push: jest.fn(), navigate: jest.fn() } }));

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
