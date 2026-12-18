// The screenshot mode itself: loaded only through ./index (dev builds started with
// EXPO_PUBLIC_SCREENSHOT_MODE=1), never in a production bundle. It fixes the clock, skips
// onboarding, and puts a stand-in radio under the screens: the sample club's stands and chat
// and three other hunters' radios (sample.ts), and this hunter signed in to the club account
// as its admin. No Bluetooth, no sign-in service, no club service.
import {
  type ClubApiClient,
  DEFAULT_LAYER_CHOICES,
  type LocationPolicy,
  promised,
} from '@huntclub/shared';
import { SAMPLE_CLUB_ID, SAMPLE_PACK_ID, samplePack } from '@huntclub/shared/sample';
import type { File } from 'expo-file-system';
import type { SQLiteDatabase } from 'expo-sqlite';
import { useEffect, useState, type ReactNode } from 'react';
import { Linking, LogBox } from 'react-native';

import { BoardRadioContext } from '../board/BoardRadio';
import { ChatRadioContext } from '../chat/ChatRadio';
import type { ChatOpening } from '../chat/ChatScreen';
import { chatStore } from '../chat/chatStore';
import { unreadStore } from '../chat/unread';
import { directConversation } from '../chat/model';
import { shapeOverlay } from '../chat/shapeOverlay';
import { CheckInRadioContext } from '../checkin/CheckInRadio';
import { ClubGroundContext, type ClubServices } from '../club/ClubProvider';
import { createAppClubServices } from '../club/cloud';
import { ENVIRONMENT_NAME } from '../club/environment';
import { fixedClubSession } from '../club/fixedSession';
import { ClubEntitlementContext } from '../club/entitlement';
import { clubMapPackFile } from '../club/mapPackFiles';
import { syncClubMapPacks, type MapPackFiles } from '../club/mapPacks';
import { saveClubSnapshot } from '../club/clubSnapshot';
import { loadOnboardedAt, markOnboarded, saveProfile } from '../db/appState';
import { openAppDatabase } from '../db';
import type { SqlDatabase } from '../db/types';
import { HarvestRadioContext } from '../harvest/HarvestRadio';
import { mapDataStore, type MapDataStore } from '../map/dataSource';
import type { MapScreenProps } from '../map/MapScreen';
import { RadioProvider } from '../radio/RadioProvider';
import { SafetyRadioContext } from '../safety/SafetyRadio';
import { useThemePreference } from '../theme';
import { appThemeOfLink } from './passes';
import {
  standInBoard,
  standInChat,
  standInCheckIn,
  standInHarvest,
  standInSafety,
} from './standIns';
import { chatShotOpening, editorShotOpening, mapShotState } from './shotStates';
import {
  SCREENSHOT_DM,
  SCREENSHOT_ENTITLEMENT,
  SCREENSHOT_ENTITLEMENT_KEY,
  SCREENSHOT_GROUND,
  SCREENSHOT_USER_ID,
  SCREENSHOT_ME,
  SCREENSHOT_NOW,
  screenshotChat,
  screenshotClubSnapshot,
  screenshotShapeId,
} from './sample';
import { screenshotMapData, screenshotZoneOnlyMapData } from './sampleRadio';

/** Moves Date.now to the fixed day (it keeps ticking), so sun times read the same every run. */
export function fixClock(at = SCREENSHOT_NOW): () => void {
  const real = Date.now;
  const offset = at - real();
  Date.now = () => real() + offset;
  return () => {
    Date.now = real;
  };
}

/**
 * The sample club's map pack, saved on the phone by the real club sync (syncClubMapPacks) as a
 * member's phone saves its club's: the committed aerial archive of the sample property
 * (@huntclub/shared/sample samplePack). The screenshot driver puts the archive in the app's club
 * map pack folder before launch (scripts/android-screenshots.ts), so the download is that file
 * and nothing is fetched. With no archive there, nothing is listed or saved (the map-pack shot
 * then fails the run: its Club map row is not on screen).
 */
export async function saveSamplePack(
  db: SqlDatabase,
  archive: Pick<File, 'exists' | 'size'> = clubMapPackFile(SAMPLE_PACK_ID),
): Promise<void> {
  const pack = samplePack(SAMPLE_CLUB_ID);
  const api = {
    listMapPacks: () =>
      promised(() => (archive.exists ? [{ ...pack, sizeBytes: archive.size }] : [])),
  } as unknown as ClubApiClient;
  const files: MapPackFiles = {
    download: () => Promise.resolve(undefined),
    exists: () => archive.exists,
    remove: () => Promise.resolve(undefined),
    tidy: () => Promise.resolve(undefined),
  };
  const mapPacks = { files, env: ENVIRONMENT_NAME };
  const { failed } = await syncClubMapPacks(db, api, mapPacks, SAMPLE_CLUB_ID, Date.now());
  if (!archive.exists || failed.length) console.warn('Screenshot mode: no sample map pack saved');
}

/**
 * The app's database, set up as after onboarding and a club sync: this phone's hunter, onboarded,
 * the sample club with this hunter as its admin (the club map editor's shots) and its map pack.
 */
async function screenshotDatabase(opened: SQLiteDatabase): Promise<void> {
  const db = await openAppDatabase(opened);
  await saveProfile(db, SCREENSHOT_ME);
  if ((await loadOnboardedAt(db)) === null) await markOnboarded(db, Date.now());
  await saveClubSnapshot(db, screenshotClubSnapshot(), Date.now());
  await saveSamplePack(db);
}

/** What every club API call does in screenshot mode: fail, as with no signal in the field. */
export const NO_CLUB_SERVICE = 'Screenshot mode has no club service';

/**
 * The club account as after signing in on this phone and syncing: this hunter, the sample club's
 * admin, signed in, with no club service to reach (every call fails, as offline, so the synced
 * club on the phone stays as it is). The Club tab then shows what a signed-in admin sees:
 * Update club info and Sign out, never Sign in.
 */
export function screenshotClubServices(): ClubServices {
  const offline = new Proxy(
    {},
    { get: () => () => Promise.reject(new Error(NO_CLUB_SERVICE)) },
  ) as ClubApiClient;
  return {
    ...createAppClubServices(),
    session: fixedClubSession(true, SCREENSHOT_USER_ID),
    api: offline,
    // The sample club's features open from its own signed token (sample.ts).
    entitlementKeys: [SCREENSHOT_ENTITLEMENT_KEY],
  };
}

const noPairedRadio = {
  load: () => Promise.resolve(null),
  save: () => Promise.resolve(undefined),
  clear: () => Promise.resolve(undefined),
};
const noBackground = { start: () => undefined, stop: () => undefined };
const noTransport = (): never => {
  throw new Error('Screenshot mode has no radio to pair');
};

/**
 * In place of AppRadioProvider: the real RadioProvider with no radio paired (so the Party tab
 * still works), and the sample club's Check In, chat, harvest sharing, clubhouse board,
 * entitlement and ground over it.
 */
const checkIn = standInCheckIn();

/**
 * Sets the app's Theme choice from each shot's deep link (shots.ts `passShotUrl`), as a hunter
 * would in Settings, so the job's red light pass draws the app in red light.
 */
export function useAppThemeFromLinks(): void {
  const { setPreference } = useThemePreference();
  useEffect(() => {
    const subscription = Linking.addEventListener('url', ({ url }) => {
      const preference = appThemeOfLink(url);
      if (preference) void setPreference(preference);
    });
    return () => subscription.remove();
  }, [setPreference]);
}

function RadioStandIn({ children }: { children: ReactNode }) {
  useAppThemeFromLinks();
  const [chat] = useState(() => standInChat(Date.now()));
  const [safety] = useState(() => standInSafety(chat));
  const [harvest] = useState(() => standInHarvest(chat));
  const [board] = useState(() => standInBoard(Date.now()));
  return (
    <RadioProvider store={noPairedRadio} createTransport={noTransport} background={noBackground}>
      <ClubEntitlementContext.Provider value={SCREENSHOT_ENTITLEMENT}>
        <ClubGroundContext.Provider value={SCREENSHOT_GROUND}>
          <CheckInRadioContext.Provider value={checkIn}>
            <ChatRadioContext.Provider value={chat}>
              <SafetyRadioContext.Provider value={safety}>
                <HarvestRadioContext.Provider value={harvest}>
                  <BoardRadioContext.Provider value={board}>{children}</BoardRadioContext.Provider>
                </HarvestRadioContext.Provider>
              </SafetyRadioContext.Provider>
            </ChatRadioContext.Provider>
          </CheckInRadioContext.Provider>
        </ClubGroundContext.Provider>
      </ClubEntitlementContext.Provider>
    </RadioProvider>
  );
}

/**
 * The Map tab for a shot (shots.ts MAP_SHOTS), in that state. It opens on the sample property
 * fitted to the open map, as for any member, upright and on its side alike.
 */
export function mapProps(shot: string | undefined): MapScreenProps {
  const state = mapShotState(shot) ?? {};
  return shot === undefined
    ? {}
    : {
        panel: state.panel ?? null,
        detent: state.detent ?? 'peek',
        // Every shot sets the layers, so one shot's overlays never carry into the next.
        layers: state.layers ?? DEFAULT_LAYER_CHOICES,
        // A shot with no frame goes back to where the map opens, so one never carries over.
        frame: state.frame ?? null,
      };
}

/**
 * The sample map for the Map tab: the club's (shown at the start), or the same club under Zone
 * only (the zone-only shot), each made once so every shot of it reads the same.
 */
export function standInMapData(now: number, store: MapDataStore = mapDataStore) {
  const data = { exact: screenshotMapData(now), zone: screenshotZoneOnlyMapData(now) };
  store.set(data.exact);
  return {
    show(policy: LocationPolicy) {
      if (store.getSnapshot() !== data[policy]) store.set(data[policy]);
    },
  };
}
export type StandInMapData = ReturnType<typeof standInMapData>;

/**
 * Puts the stand-in radio and the map in the shot's state: checked in only where the shot says
 * so, under the club's policy (Zone only for the zone-only shot, else Exact, so it never carries
 * into the next map shot), and Dale's shared line on the map only for the chat-shapes shot.
 */
export function prepareMapShot(
  shot: string | undefined,
  mapData: StandInMapData,
  radio: ReturnType<typeof standInCheckIn> = checkIn,
): void {
  const state = mapShotState(shot);
  const policy: LocationPolicy = state?.zoneOnly ? 'zone' : 'exact';
  radio.setCheckedIn(!!state?.checkedIn, policy);
  mapData.show(policy);
  if (state?.chatShapes)
    shapeOverlay.show({
      conversation: directConversation(SCREENSHOT_DM.node),
      name: SCREENSHOT_DM.name,
      focus: screenshotShapeId(Date.now()),
    });
  else shapeOverlay.hide();
}

/** Chat for a shot (shots.ts CHAT_SHOTS): Dale's direct thread, its menu open or not. */
function chatProps(shot: string | undefined): { opening?: ChatOpening } {
  const opening = chatShotOpening(shot);
  return opening ? { opening } : {};
}

/** Starts the mode once: the fixed clock, quiet dev warnings, the sample map and chat. */
export function startScreenshotMode() {
  fixClock();
  // Dev warnings would cover the bottom of every shot.
  LogBox.ignoreAllLogs(true);
  const now = Date.now();
  const mapData = standInMapData(now);
  const chat = screenshotChat(now);
  for (const item of chat) chatStore.add(item);
  // The sample chat was read on this phone: no unread badge in the shots.
  new Set(chat.map((item) => item.conversation)).forEach((c) => unreadStore.view(c));
  unreadStore.view(null);
  return {
    initDatabase: screenshotDatabase,
    clubServices: screenshotClubServices(),
    RadioStandIn,
    mapProps,
    prepareMapShot: (shot: string | undefined) => prepareMapShot(shot, mapData),
    chatProps,
    /** What the club map editor opens on for an editor shot (shots.ts EDITOR_SHOTS). */
    editorOpening: editorShotOpening,
    /**
     * The screens follow the phone's rotation (the app is otherwise upright), so the job's pass
     * on its side shows the short window; the upright passes hold the phone upright.
     */
    orientation: 'default' as const,
  };
}

export type ScreenshotMode = ReturnType<typeof startScreenshotMode>;
