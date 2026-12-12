// The UI Director's app jobs (docs/JOBS.md, surface A): from the tab the app opens on (Map), each
// job's entry point shows within 2 taps, and within the job's own start budget in the table, and
// opens the job. The whole app runs as the dev-only screenshot mode runs it (sampleApp.tsx): this
// hunter is the sample club's admin, the club synced, the stand-in radio. A job the app cannot do
// yet is an `it.failing` naming why: it passes while the entry is missing, and fails (to be made
// an ordinary case) once it is there.
import { SHARE_APP } from '@huntclub/shared/shareLinks';
import { ADMIN_PATH, adminPageHash, APP_NAME, FORMER_APP_NAME } from '@huntclub/shared/app';
import {
  ACCOUNT_DELETION,
  CLUB_SETTINGS,
  CLUB_SWITCHER,
  CREATE_CLUB,
  RESET_CLUB_KEY,
} from '@huntclub/shared';
import { jobById, readJobs } from '@huntclub/shared/jobs';
import { SAMPLE_PROPERTY } from '@huntclub/shared/sample';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { resolve } from 'node:path';
import { Linking } from 'react-native';

import { feedbackMailUrl } from '../../about/feedback';
import { CHECK_IN_ROUTE } from '../../checkin/routes';
import { clubCopy } from '../../club/copy';
import { editCopy } from '../../club/edit/copy';
import { CLUB_DETAILS_ROUTE, CLUB_MAP_ROUTE, MEMBERS_ROUTE } from '../../club/routes';
import { LOG_A_HARVEST } from '../../harvest/LogHarvestRow';
import { partyCopy } from '../../party/copy';
import { SCAN_ROW_LABEL } from '../../party/ScanCodeRow';
import { PERMISSION_BUTTONS } from '../../permissions/askPermission';
import { PERMISSION_FIXES, PERMISSION_REASONS } from '../../permissions/reasons';
import { LOCATION_PERMISSION_COPY } from '../../permissions/location';
import { NOTIFICATIONS_PERMISSION_COPY } from '../../permissions/notifications';
import { BLUETOOTH_PERMISSION_COPY_BY_OS } from '../../permissions/bluetooth';
import { nameCopy } from '../../profile/copy';
import { onboardingCopy } from '../../onboarding/copy';
import { OnboardingScreen } from '../../onboarding/OnboardingScreen';
import { radioCopy } from '../../radio/copy';
import { ASK_FOR_A_HAND } from '../../safety/wording';
import { fakeNotifications } from '../../test-utils/fakeNotifications';
import { FAKE_SCAN_LABEL } from '../../test-utils/fakeQrScanner';
import { renderSampleApp, routeStandIn, withNoClubYet } from '../../test-utils/sampleApp';
import { renderWithRadio } from '../../test-utils/renderWithRadio';
import { APP_LABELS } from '@huntclub/shared';
import { TABS, type TabName } from '../tabs';

jest.mock(
  '../../screenshot',
  () =>
    jest.requireActual<typeof import('../../test-utils/sampleAppModules')>(
      '../../test-utils/sampleAppModules',
    ).screenshotModeOn,
);
jest.mock(
  'expo-sqlite',
  () =>
    jest.requireActual<typeof import('../../test-utils/sampleAppModules')>(
      '../../test-utils/sampleAppModules',
    ).fakeSqliteModule,
);
jest.mock(
  'expo-font',
  () =>
    jest.requireActual<typeof import('../../test-utils/sampleAppModules')>(
      '../../test-utils/sampleAppModules',
    ).loadedFontsModule,
);
jest.mock(
  '@maplibre/maplibre-react-native',
  () =>
    jest.requireActual<typeof import('../../test-utils/fakeMapLibre')>(
      '../../test-utils/fakeMapLibre',
    ).fakeMapLibreModule,
);
jest.mock(
  'react-native-ble-manager',
  () =>
    jest.requireActual<typeof import('../../test-utils/fakeBleManager')>(
      '../../test-utils/fakeBleManager',
    ).fakeBleManagerModule,
);
jest.mock(
  'expo-notifications',
  () =>
    jest.requireActual<typeof import('../../test-utils/fakeNotifications')>(
      '../../test-utils/fakeNotifications',
    ).fakeNotificationsModule,
);
jest.mock(
  '../../../modules/phone-settings',
  () =>
    jest.requireActual<typeof import('../../test-utils/fakePhoneSettings')>(
      '../../test-utils/fakePhoneSettings',
    ).fakePhoneSettingsModule,
);
jest.mock(
  '../../components/QrScanner',
  () =>
    jest.requireActual<typeof import('../../test-utils/fakeQrScanner')>(
      '../../test-utils/fakeQrScanner',
    ).fakeQrScannerModule,
);
jest.mock(
  '../../permissions/camera',
  () =>
    jest.requireActual<typeof import('../../test-utils/fakeQrScanner')>(
      '../../test-utils/fakeQrScanner',
    ).fakeCameraPermissionModule,
);

const JOBS = readJobs(resolve(__dirname, '../../../..'));

/** The tab the app opens on. */
const LANDING: TabName = 'index';
/** The UI Director's rule for the app: every job's entry point within 2 taps of the landing tab. */
const MAX_TAPS = 2;

/** A control's spoken label, as its title alone or its title then its detail ("Members. 4 members"). */
const titled = (title: string) =>
  new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\.|$)`);

/**
 * What the entry opens: a screen (its route), a page in the browser, a new email in the mail app
 * (its whole link), or words on a sheet.
 */
type Opens = { route: string } | { url: string } | { mail: string } | { text: string | RegExp };

interface AppJob {
  id: string;
  /** The tab it starts on. */
  tab: TabName;
  /** A tap on the way, after the tab (H08: the map's pill, which opens its status card). */
  via?: RegExp;
  /** The entry point: the control (or, for H07, the controls) the job starts from, or its words. */
  entry: (string | RegExp)[];
  /** Where a tap on the (first) entry goes. */
  opens?: Opens;
  /** The phone's state before the app opens (H08: notifications refused). */
  arrange?: () => void;
}

/** Every app job, in docs/JOBS.md order. */
const APP_JOBS: AppJob[] = [
  // First sign-in, no club yet: the club account's Create club row (Create another club once
  // there is one, A19) opens the create sheet.
  {
    id: 'A02',
    tab: 'party',
    arrange: withNoClubYet,
    entry: [titled(CREATE_CLUB.action)],
    opens: { text: CREATE_CLUB.description },
  },
  {
    id: 'A03',
    tab: 'party',
    entry: [titled(CLUB_SETTINGS.open)],
    opens: { route: CLUB_DETAILS_ROUTE },
  },
  // The club map editor: the property line, stands and zones.
  { id: 'A04', tab: 'party', entry: [titled(editCopy.entry)], opens: { route: CLUB_MAP_ROUTE } },
  { id: 'A05', tab: 'party', entry: [titled(editCopy.entry)], opens: { route: CLUB_MAP_ROUTE } },
  { id: 'A06', tab: 'party', entry: [titled(editCopy.entry)], opens: { route: CLUB_MAP_ROUTE } },
  { id: 'A07', tab: 'party', entry: [titled(editCopy.entry)], opens: { route: CLUB_MAP_ROUTE } },
  // Invites and the Club QR code are made on the web admin's Roster, opened in the browser.
  {
    id: 'A08',
    tab: 'party',
    entry: [titled(clubCopy.section.invite)],
    opens: { url: adminPageHash('roster') },
  },
  // Members: each member's Change role and Remove from club.
  {
    id: 'A09',
    tab: 'party',
    entry: [titled(clubCopy.section.members)],
    opens: { route: MEMBERS_ROUTE },
  },
  {
    id: 'A10',
    tab: 'party',
    entry: [titled(clubCopy.section.members)],
    opens: { route: MEMBERS_ROUTE },
  },
  {
    id: 'A12',
    tab: 'party',
    entry: [titled(RESET_CLUB_KEY.action)],
    opens: { text: RESET_CLUB_KEY.title },
  },
  {
    id: 'A13',
    tab: 'party',
    entry: [titled(clubCopy.section.invite)],
    opens: { url: adminPageHash('roster') },
  },
  {
    id: 'A19',
    tab: 'party',
    entry: [titled(CLUB_SWITCHER.createAnother)],
    opens: { text: CREATE_CLUB.description },
  },
  { id: 'A20', tab: 'party', entry: [titled(clubCopy.section.signOut)] },
  // The club's settings (an admin's Edit club; a member's Club settings), whose danger zone holds
  // Leave club and Delete club (ClubDetailsScreen; leaveOrDeleteClub.test.tsx walks them).
  {
    id: 'A21',
    tab: 'party',
    entry: [titled(CLUB_SETTINGS.open)],
    opens: { route: CLUB_DETAILS_ROUTE },
  },
  {
    id: 'A22',
    tab: 'party',
    entry: [titled(nameCopy.title)],
    opens: { text: nameCopy.nameLabel },
  },
  // The last of the Club account rows (signed in only), opening its confirm sheet.
  {
    id: 'A23',
    tab: 'party',
    entry: [titled(ACCOUNT_DELETION.action)],
    opens: { text: ACCOUNT_DELETION.title },
  },
  {
    id: 'H01',
    tab: 'party',
    entry: [SCAN_ROW_LABEL],
    opens: { text: FAKE_SCAN_LABEL },
  },
  { id: 'H02', tab: 'index', entry: ['Check In'], opens: { route: CHECK_IN_ROUTE } },
  // My harvests on the Club tab (on the Map tab the row is in the sheet's half detent).
  { id: 'H03', tab: 'party', entry: [titled(LOG_A_HARVEST)] },
  { id: 'H04', tab: 'party', entry: [titled(partyCopy.step.start)] },
  {
    id: 'H05',
    tab: 'index',
    entry: [APP_LABELS.layers],
    opens: { text: APP_LABELS.savedOnThisPhone },
  },
  { id: 'H06', tab: 'index', entry: [ASK_FOR_A_HAND] },
  // Account settings: the rows themselves, on the Club tab.
  {
    id: 'H07',
    tab: 'party',
    entry: [titled('System'), titled('100%'), radioCopy.pair.title, clubCopy.section.signOut],
  },
  {
    id: 'H08',
    tab: 'index',
    arrange: () => fakeNotifications.allow(false),
    // The map's pill says alerts won't reach a locked phone; a tap opens its card.
    via: titled(SAMPLE_PROPERTY.name),
    entry: [PERMISSION_FIXES.alerts.denied, PERMISSION_BUTTONS.openSettings],
  },
  // About's Send feedback: a new email to us in the phone's mail app (this phone has one).
  {
    id: 'H09',
    tab: 'party',
    arrange: () => jest.spyOn(Linking, 'canOpenURL').mockResolvedValue(true),
    entry: [titled(APP_LABELS.sendFeedback)],
    opens: { mail: feedbackMailUrl() },
  },
  // Share Overcastly: About's row, which opens the phone's share sheet (about/shareApp.test.tsx
  // walks the sheet on iOS and Android).
  { id: 'H10', tab: 'party', entry: [titled(SHARE_APP.action)] },
];

/** Jobs the app cannot do yet (from the Club tab): the entry the job needs, and why it is missing. */
const NOT_YET: { id: string; entry: RegExp; why: string }[] = [];

/**
 * Checks across every screen rather than one entry (docs/JOBS.md, X jobs): X01, the former name
 * shows on no screen.
 */
const SWEEPS: { id: string }[] = [{ id: 'X01' }];

/** Lets what waits on the sample app (its database, sync and screens) happen. */
const settle = () => act(async () => undefined);

/** A control (by its spoken label) or words the hunter can see. */
const shown = (what: string | RegExp) =>
  screen.findByLabelText(what).catch(() => screen.findByText(what));

/** Taps a control the hunter can see, and lets what it opens draw. */
async function tap(label: string | RegExp): Promise<void> {
  await fireEvent.press(await screen.findByLabelText(label));
  await settle();
}

/** Opens the sample app on its landing tab and walks to the job's entry: the taps it took. */
async function reachEntry(job: Pick<AppJob, 'tab' | 'via' | 'arrange'>): Promise<number> {
  job.arrange?.();
  await renderSampleApp();
  await screen.findByLabelText(TABS.find((t) => t.name === LANDING)!.accessibilityLabel);
  await settle();
  let taps = 0;
  if (job.tab !== LANDING) {
    await tap(TABS.find((t) => t.name === job.tab)!.accessibilityLabel);
    taps += 1;
  }
  if (job.via) {
    await tap(job.via);
    taps += 1;
  }
  return taps;
}

/** The browser: a page the app opens there (the web admin's Roster). */
let openURL: jest.SpiedFunction<typeof Linking.openURL>;

beforeEach(() => {
  fakeNotifications.reset();
  fakeNotifications.allow(true);
  openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
});
afterEach(() => jest.restoreAllMocks());

describe('app jobs: the entry point within 2 taps of the Map tab', () => {
  it('has a case for every app job in docs/JOBS.md', () => {
    const appJobs = JOBS.filter((job) => job.surfaces.includes('A')).map((job) => job.id);
    expect([...APP_JOBS, ...NOT_YET, ...SWEEPS].map((job) => job.id).sort()).toEqual(
      appJobs.sort(),
    );
  });

  it.each(APP_JOBS.map((job) => [`${job.id} ${jobById(JOBS, job.id).job}`, job] as const))(
    '%s',
    async (_, job) => {
      const taps = await reachEntry(job);
      for (const entry of job.entry) expect(await shown(entry)).toBeVisible();
      expect(taps).toBeLessThanOrEqual(MAX_TAPS);
      expect(taps).toBeLessThanOrEqual(jobById(JOBS, job.id).budget!.start.A!);
      const opens = job.opens;
      if (!opens) return;
      await tap(job.entry[0]!);
      if ('route' in opens) expect(await screen.findByText(routeStandIn(opens.route))).toBeTruthy();
      else if ('mail' in opens) expect(openURL).toHaveBeenLastCalledWith(opens.mail);
      else if ('url' in opens)
        // The admin page, whatever the link's query (src=app).
        expect(openURL).toHaveBeenLastCalledWith(
          expect.stringMatching(new RegExp(`${ADMIN_PATH}(\\?[^#]*)?${opens.url}$`)),
        );
      else expect((await screen.findAllByText(opens.text))[0]).toBeVisible();
    },
  );

  // Fails while the entry is missing (so it passes as `failing`); once the app has it, this
  // fails: move the job to APP_JOBS. Jest refuses an empty table, so only while there is one.
  if (NOT_YET.length > 0)
    it.failing.each(NOT_YET.map((job) => [`${job.id} ${jobById(JOBS, job.id).job}`, job] as const))(
      '%s (not in the app yet)',
      async (_, job) => {
        await reachEntry({ tab: 'party' });
        expect(await screen.findByLabelText(job.entry)).toBeVisible();
      },
    );
});

/** The former name, however it is spaced or cased. */
const FORMER = new RegExp(FORMER_APP_NAME.split(' ').join('\\s*'), 'i');
/** Every string in a copy object, however deep. */
const stringsIn = (value: unknown): string[] =>
  typeof value === 'string'
    ? [value]
    : value && typeof value === 'object'
      ? Object.values(value).flatMap(stringsIn)
      : [];

type Rendered = ReturnType<typeof screen.toJSON>;
/** The words on screen: text, and every string prop (spoken labels, hints, placeholders). */
const wordsOnScreen = (node: Rendered): string[] =>
  !node
    ? []
    : Array.isArray(node)
      ? node.flatMap(wordsOnScreen)
      : [
          ...Object.values(node.props).filter((v): v is string => typeof v === 'string'),
          ...(node.children ?? []).flatMap((c) => (typeof c === 'string' ? [c] : wordsOnScreen(c))),
        ];

describe(`X01 ${jobById(JOBS, 'X01').job}`, () => {
  it('shows the app name and never the former one on any tab', async () => {
    await reachEntry({ tab: LANDING });
    for (const tab of TABS) {
      if (tab.name !== LANDING) await tap(tab.accessibilityLabel);
      const words = wordsOnScreen(screen.toJSON());
      expect(words.length).toBeGreaterThan(0);
      expect(words.filter((w) => FORMER.test(w))).toEqual([]);
    }
  });

  it('welcomes the hunter to the app by its name in onboarding', async () => {
    await renderWithRadio(
      <OnboardingScreen
        onFinish={jest.fn()}
        onProfile={jest.fn()}
        onClubCode={jest.fn()}
        onDownloadMap={jest.fn()}
      />,
    );
    expect(screen.getByText(onboardingCopy.welcome.title)).toBeVisible();
    expect(onboardingCopy.welcome.title).toContain(APP_NAME);
    expect(wordsOnScreen(screen.toJSON()).filter((w) => FORMER.test(w))).toEqual([]);
  });

  it('names the app by its name in every permission prompt and fix (the iOS prompts too)', () => {
    const words = stringsIn([
      onboardingCopy,
      PERMISSION_REASONS,
      PERMISSION_FIXES,
      // The camera module is the scanner's stand-in here: its words come from the real one.
      jest.requireActual<typeof import('../../permissions/camera')>('../../permissions/camera')
        .CAMERA_PERMISSION_COPY,
      LOCATION_PERMISSION_COPY,
      NOTIFICATIONS_PERMISSION_COPY,
      BLUETOOTH_PERMISSION_COPY_BY_OS,
      partyCopy,
      clubCopy,
    ]);
    expect(words.filter((w) => FORMER.test(w))).toEqual([]);
    expect(words.filter((w) => /\bHunt Club\b/.test(w))).toEqual([]);
    expect(PERMISSION_REASONS.bluetooth).toContain(APP_NAME);
  });
});
