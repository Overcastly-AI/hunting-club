/**
 * The UI Director's app jobs (docs/JOBS.md, surface A): each job's entry point, as
 * jobEntryPoints.test.tsx walks to it.
 */
import { SHARE_APP } from '@huntclub/shared/shareLinks';
import { adminPageHash } from '@huntclub/shared/app';
import {
  ACCOUNT_DELETION,
  CLUB_SETTINGS,
  CLUB_SWITCHER,
  CREATE_CLUB,
  RESET_CLUB_KEY,
  ASK_FOR_A_HAND,
  APP_LABELS,
} from '@huntclub/shared';
import { SAMPLE_PROPERTY } from '@huntclub/shared/sample';
import { Linking } from 'react-native';

import { feedbackMailUrl } from '../about/feedback';
import { CHECK_IN_ROUTE } from '../checkin/routes';
import { clubCopy } from '../club/copy';
import { editCopy } from '../club/edit/copy';
import { CLUB_DETAILS_ROUTE, CLUB_MAP_ROUTE, MEMBERS_ROUTE } from '../club/routes';
import { LOG_A_HARVEST } from '../harvest/LogHarvestRow';
import { partyCopy } from '../party/copy';
import { SCAN_ROW_LABEL } from '../party/ScanCodeRow';
import { PERMISSION_BUTTONS } from '../permissions/askPermission';
import { PERMISSION_FIXES } from '../permissions/reasons';
import { nameCopy } from '../profile/copy';
import { radioCopy } from '../radio/copy';
import { fakeNotifications } from './fakeNotifications';
import { FAKE_SCAN_LABEL } from './fakeQrScanner';
import { withNoClubYet } from './sampleApp';
import { type TabName } from '../navigation/tabs';

/** A control's spoken label, as its title alone or its title then its detail ("Members. 4 members"). */
export const titled = (title: string) =>
  new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\.|$)`);

/**
 * What the entry opens: a screen (its route), a page in the browser, a new email in the mail app
 * (its whole link), or words on a sheet.
 */
export type Opens =
  { route: string } | { url: string } | { mail: string } | { text: string | RegExp };

export interface AppJob {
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
export const APP_JOBS: AppJob[] = [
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
