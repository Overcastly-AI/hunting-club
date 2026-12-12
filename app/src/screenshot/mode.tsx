// The screenshot mode itself: loaded only through ./index (dev builds started with
// EXPO_PUBLIC_SCREENSHOT_MODE=1), never in a production bundle. It fixes the clock, skips
// onboarding, and puts a stand-in radio under the screens: the sample club's stands and chat
// and three other hunters' radios (sample.ts), and this hunter signed in to the club account
// as its admin. No Bluetooth, no sign-in service, no club service.
import { LocationPrivacy, type MemberCheckIn, type OpenCheckIn } from '@huntclub/core';
import {
  checkInShare,
  type ClubApiClient,
  DEFAULT_LAYER_CHOICES,
  DEFAULT_LOCATION_POLICY,
  type LocationPolicy,
  MINUTE_MS,
  promised,
} from '@huntclub/shared';
import { SAMPLE_CLUB_ID, SAMPLE_PACK_ID, samplePack } from '@huntclub/shared/sample';
import type { File } from 'expo-file-system';
import type { SQLiteDatabase } from 'expo-sqlite';
import { useEffect, useState, type ReactNode } from 'react';
import { Linking, LogBox } from 'react-native';

import { BoardRadioContext, type BoardRadio } from '../board/BoardRadio';
import { ChatRadioContext, type ChatRadio } from '../chat/ChatRadio';
import type { ChatOpening } from '../chat/ChatScreen';
import { chatStore } from '../chat/chatStore';
import { directConversation } from '../chat/model';
import { shapeOverlay } from '../chat/shapeOverlay';
import {
  CheckInRadioContext,
  type CheckInRadio,
  type StandOccupancy,
} from '../checkin/CheckInRadio';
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
import { HarvestRadioContext, type HarvestRadio } from '../harvest/HarvestRadio';
import { mapDataStore, type MapDataStore } from '../map/dataSource';
import type { MapScreenProps } from '../map/MapScreen';
import { memberIdentity } from '../map/meshMapData';
import { RadioProvider } from '../radio/RadioProvider';
import { SafetyRadioContext, type SafetyRadio } from '../safety/SafetyRadio';
import { useThemePreference } from '../theme';
import { appThemeOfLink, chatShotOpening, editorShotOpening, mapShotState } from './shots';
import {
  SCREENSHOT_CHECK_IN_PLACEMENT,
  SCREENSHOT_CLUB,
  SCREENSHOT_DM,
  SCREENSHOT_ENTITLEMENT,
  SCREENSHOT_ENTITLEMENT_KEY,
  SCREENSHOT_GRACE_MINUTES,
  SCREENSHOT_GROUND,
  SCREENSHOT_USER_ID,
  SCREENSHOT_ME,
  SCREENSHOT_NODES,
  SCREENSHOT_NOW,
  screenshotBoard,
  screenshotBoardUnder,
  screenshotChat,
  screenshotClubSnapshot,
  screenshotMapData,
  screenshotShapeId,
  screenshotZoneOnlyMapData,
  SCREENSHOT_ZONE_ONLY,
} from './sample';

/** Moves Date.now to the fixed day (it keeps ticking), so sun times read the same every run. */
export function fixClock(at = SCREENSHOT_NOW): () => void {
  const real = Date.now;
  const offset = at - real();
  Date.now = () => real() + offset;
  return () => {
    Date.now = real;
  };
}

const sent = () => ({ id: 0, result: Promise.resolve({ status: 'sent' as const }) });
const never = () => () => undefined;

/**
 * Check In for the sample club: its open stands; nobody checked in until a shot says so. The
 * club's location policy is Exact unless a shot says Zone only (the zone-only shot), and what our
 * check-in shares follows it by the shared rule (checkInShare), as CheckInController's does.
 */
export function standInCheckIn(): CheckInRadio & {
  setCheckedIn: (on: boolean, policy?: LocationPolicy) => void;
} {
  const listeners = new Set<() => void>();
  const on = (_event: 'change', listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  const checkIns = {
    current: null as OpenCheckIn | null,
    on,
    checkIn: sent,
    checkOut: sent,
    extend: sent,
  };
  const privacy = new LocationPrivacy();
  // Who is in which stand: the other hunters' check-ins as heard under the club's policy (Dale's
  // names Creek Stand under Exact, no stand under Zone only), named as the app names them.
  let heard = screenshotBoardUnder(Date.now(), DEFAULT_LOCATION_POLICY);
  const heardListeners = new Set<(all: MemberCheckIn[]) => void>();
  const board: StandOccupancy['board'] = {
    get all() {
      return heard.checkIns;
    },
    on: (_event, listener) => {
      heardListeners.add(listener);
      return () => heardListeners.delete(listener);
    },
  };
  const nameOf = (node: number) =>
    memberIdentity(heard.nodes.get(node), node, heard.names).displayName;
  return {
    audience: 'club',
    graceMinutes: SCREENSHOT_GRACE_MINUTES,
    club: { ...SCREENSHOT_CLUB, board, nameOf },
    checkIns: checkIns as unknown as CheckInRadio['checkIns'],
    sharing: {
      privacy,
      get share() {
        return checkIns.current ? (checkIns.current.share ?? DEFAULT_LOCATION_POLICY) : null;
      },
      policyWaiting: false,
      get current() {
        return checkIns.current;
      },
      on,
    } as unknown as CheckInRadio['sharing'],
    /**
     * Checked in at the open stand since 40 minutes ago, or not checked in, under the club's
     * `policy` (Exact unless given): under Zone only it shares the stand's zone (its `where`).
     */
    setCheckedIn(checkedIn, policy = DEFAULT_LOCATION_POLICY) {
      const now = Date.now();
      privacy.setPolicy(policy);
      heard = screenshotBoardUnder(now, policy);
      for (const listener of heardListeners) listener(heard.checkIns);
      const share = checkInShare(policy, privacy.showExact);
      checkIns.current = checkedIn
        ? {
            placement: SCREENSHOT_CHECK_IN_PLACEMENT,
            messageId: 0x7000,
            checkedInAt: now - 40 * MINUTE_MS,
            modeSince: now - 40 * MINUTE_MS,
            policy,
            share,
            ...(share === 'zone' ? { where: SCREENSHOT_ZONE_ONLY.where } : {}),
          }
        : null;
      for (const listener of listeners) listener();
    },
  };
}

/** Whole-club chat with the three other hunters' radios as the people to message. */
export function standInChat(now: number): ChatRadio {
  const lastHeard = Math.floor(now / 1000);
  const nodes = new Map(SCREENSHOT_NODES.others.map((n) => [n.num, { ...n, lastHeard }]));
  let packetId = 0x6000;
  return {
    client: {
      on: never,
      sendText: () => ({ ...sent(), id: packetId++ }),
      sendAppMessage: () => ({ ...sent(), id: packetId++ }),
      // Every radio in the shot has swapped node info with ours: nothing to ask for.
      hasPublicKey: () => true,
      requestNodeInfo: () => undefined,
      myNodeNum: SCREENSHOT_NODES.me,
      nodes,
    },
    delivery: { track: () => undefined, on: never },
    board: { get: () => undefined },
    audience: 'club',
    groupSize: () => SCREENSHOT_NODES.others.length,
    channelOf: (segment) => (segment === 'club' ? 0 : 1),
    segmentOfChannel: (channel) => (channel === 0 ? 'club' : 'party'),
  };
}

/**
 * Ask for a Hand over the stand-in chat radio: the slide is live (nothing is sent on a shot), so
 * the sheet shows what a hunter with a radio sees, not "connect your radio".
 */
export function standInSafety(chat: ChatRadio): SafetyRadio {
  return {
    client: chat.client,
    help: {
      current: null,
      on: never,
      ask: () => undefined,
      cancel: () => undefined,
    } as unknown as SafetyRadio['help'],
    helpInbox: {
      all: [],
      on: never,
      dismiss: () => undefined,
      markSeen: () => undefined,
      answer: () => null,
    },
    overdue: { on: never, selfPrompt: null } as unknown as SafetyRadio['overdue'],
    // A shot's board: nobody has checked out.
    board: { get: (n) => chat.board.get(n), checkedOutAt: () => undefined },
    audience: chat.audience,
  };
}

/** Sharing a harvest with the sample club (the Log a harvest shot): nothing is sent. */
export function standInHarvest(chat: ChatRadio): HarvestRadio {
  return {
    sharer: {
      share: sent,
      sharing: () => 'exact',
      whereOf: () => undefined,
      whereToKeep: () => undefined,
    } as unknown as HarvestRadio['sharer'],
    audience: chat.audience,
    channelOf: chat.channelOf,
  };
}

/**
 * The clubhouse board's own radio (the board shot): the three other hunters heard and checked in
 * where the map puts them, the club's stands and their names. Nothing changes while it is shown.
 */
export function standInBoard(now: number): BoardRadio {
  const { myNodeNum, nodes, checkIns, stands, names } = screenshotBoard(now);
  return {
    client: { on: never, myNodeNum, nodes, state: 'ready' },
    board: { on: never, all: checkIns, checkedOutAt: () => undefined },
    graceMinutes: SCREENSHOT_GRACE_MINUTES,
    stands,
    names,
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
  const { failed } = await syncClubMapPacks(
    db,
    api,
    files,
    ENVIRONMENT_NAME,
    SAMPLE_CLUB_ID,
    Date.now(),
  );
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
  for (const item of screenshotChat(now)) chatStore.add(item);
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
