// The admin pages' shots.
import { DELETE_CLUB, LEAVE_CLUB } from '@huntclub/shared';
import { type DemoScenario } from '../../../src/demo/demoScenarios';
import { adminChecks, andAdmin } from '../adminChecks';
import { clubSkeleton } from '../loadingChecks';
import {
  buildPack,
  createAnother,
  customRange,
  openAccount,
  openBuild,
  openClubSwitcher,
  openClubs,
  openInvite,
  pressDanger,
} from '../pageActions';
import { linkStand, pickZoneRow } from '../standActions';
import { rowActionsInView, standSelected, standsLayout, zoneSelected } from '../standsChecks';
import { type Page, type Shot } from '../types';
import { CLUB_END_VIEWPORTS, CLUB_VIEWPORTS, ONCE, ONCE_EACH } from '../viewports';

const clubEnd = (
  name: string,
  scenario: DemoScenario,
  act?: (page: Page) => Promise<void>,
): Shot => ({
  name,
  scenario,
  hash: '#/settings',
  viewports: CLUB_END_VIEWPORTS,
  check: adminChecks,
  ...(act ? { act, windowOnly: true } : {}),
});
/** Switch clubs or create another club (job A19): the desktop and the SE upright, both themes. */
const clubSwitch = (
  name: string,
  scenario: DemoScenario,
  act: (page: Page) => Promise<unknown>,
): Shot => ({
  name,
  scenario,
  hash: '#/settings',
  viewports: CLUB_END_VIEWPORTS,
  check: adminChecks,
  act: async (page) => void (await act(page)),
  windowOnly: true,
});

/** The admin pages: Roster, Club settings, the loading states, Stands and zones, Harvests, Map packs, Billing. */
export const ADMIN_SHOTS: readonly Shot[] = [
  { name: 'roster', scenario: 'trial', hash: '#/roster', check: adminChecks },
  { name: 'club-settings', scenario: 'trial', hash: '#/settings', check: adminChecks },
  // Job A21: the Danger zone for an admin and a member, each confirm, and each refusal.
  clubEnd('club-end-admin', 'canceled'),
  clubEnd('club-end-member', 'member'),
  clubEnd('club-end-leave', 'member', pressDanger(LEAVE_CLUB.action)),
  clubEnd('club-end-delete', 'canceled', pressDanger(DELETE_CLUB.action, true)),
  clubEnd('club-end-leave-alone', 'alone', pressDanger(LEAVE_CLUB.action)),
  clubEnd('club-end-delete-plan-on', 'trial', pressDanger(DELETE_CLUB.action)),
  // Job A19: the switcher with the account's clubs, Create another club's form, and the limit.
  clubSwitch('switch-clubs', 'clubs', openClubs),
  clubSwitch('switch-clubs-create', 'clubs', createAnother),
  clubSwitch('switch-clubs-limit', 'clubLimit', openClubs),
  {
    name: 'roster-invite',
    scenario: 'trial',
    hash: '#/roster',
    act: openInvite,
    check: adminChecks,
    windowOnly: true,
  },
  {
    name: 'roster-empty',
    scenario: 'alone',
    hash: '#/roster',
    only: ONCE_EACH,
    check: adminChecks,
  },
  // The club service never answers: the skeletons, past their 200 ms wait.
  { name: 'loading', scenario: 'loading', hash: '#/roster' },
  { name: 'loading-harvests', scenario: 'loading', hash: '#/harvests', only: ONCE_EACH },
  // UI review 2026-12-09: the cold load is the view as it lands, on both phones and a desktop.
  {
    name: 'loading-my-club',
    scenario: 'loading',
    hash: '#/club',
    ready: '[data-shape="map"]',
    only: [...ONCE_EACH, [375, 'dark']],
    check: clubSkeleton,
  },
  {
    name: 'loading-billing',
    scenario: 'loading',
    hash: '#/billing',
    ready: '[data-shape="billing"]',
    only: ONCE_EACH,
  },
  {
    name: 'loading-stands',
    scenario: 'loading',
    hash: '#/stands',
    ready: '[data-shape="places-cards"]',
    only: ONCE_EACH,
  },
  { name: 'stands', scenario: 'trial', hash: '#/stands', check: andAdmin(standsLayout) },
  {
    name: 'stands-selected',
    scenario: 'trial',
    hash: '#/stands',
    act: linkStand,
    check: andAdmin(standSelected),
  },
  {
    name: 'stands-zone',
    scenario: 'trial',
    hash: '#/stands',
    act: pickZoneRow,
    check: andAdmin(zoneSelected),
  },
  // UI review 2026-12-08: a zone's "Fix this zone" words wrap, so the page fits a 375 and a 390
  // phone (no sideways scroll, the tab bar the window's width) and every row's Actions show
  // whole in the tables' pane, unscrolled, at every My club size.
  {
    name: 'stands-zone-problem',
    scenario: 'zoneProblem',
    hash: '#/stands',
    viewports: CLUB_VIEWPORTS,
    check: andAdmin(rowActionsInView),
  },
  {
    name: 'stands-empty',
    scenario: 'noLine',
    hash: '#/stands',
    only: ONCE_EACH,
    check: adminChecks,
  },
  { name: 'harvests', scenario: 'trial', hash: '#/harvests', check: adminChecks },
  {
    name: 'harvests-custom',
    scenario: 'trial',
    hash: '#/harvests',
    act: customRange,
    only: ONCE_EACH,
    check: adminChecks,
  },
  { name: 'map-packs', scenario: 'trial', hash: '#/maps', check: adminChecks },
  {
    name: 'map-packs-build',
    scenario: 'trial',
    hash: '#/maps',
    act: openBuild,
    check: adminChecks,
    windowOnly: true,
  },
  {
    name: 'map-packs-building',
    scenario: 'trial',
    hash: '#/maps',
    act: buildPack,
    only: ONCE_EACH,
    check: adminChecks,
  },
  { name: 'billing', scenario: 'trial', hash: '#/billing', check: adminChecks },
  { name: 'not-found', scenario: 'trial', hash: '#/no-such-page' },
  { name: 'account-menu', scenario: 'active', hash: '#/roster', act: openAccount },
  {
    name: 'club-switcher',
    scenario: 'active',
    hash: '#/roster',
    act: openClubSwitcher,
    only: ONCE,
  },
  { name: 'billing-active', scenario: 'active', hash: '#/billing', only: ONCE },
  { name: 'billing-ending', scenario: 'ending', hash: '#/billing', only: ONCE },
  {
    name: 'billing-past-due',
    scenario: 'pastDue',
    hash: '#/billing',
    only: ONCE_EACH,
    check: adminChecks,
  },
  { name: 'billing-canceled', scenario: 'canceled', hash: '#/billing', only: ONCE },
  {
    name: 'billing-none',
    scenario: 'none',
    hash: '#/billing',
    only: ONCE_EACH,
    check: adminChecks,
  },
  { name: 'billing-no-plans', scenario: 'noPlans', hash: '#/billing', only: ONCE },
  { name: 'billing-no-club', scenario: 'noClub', hash: '#/billing', only: ONCE },
];
