import {
  ClipboardList,
  CreditCard,
  Map as MapIcon,
  Settings,
  ShieldUser,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { ADMIN_PAGES, adminPageHash, type AdminPagePath } from '@huntclub/shared/app';
import { lazy, type ComponentType, type ReactNode } from 'react';
import type { ClubApi } from '../api/types';
import type { LoadingLayout } from '../components/Loading';
import { MAP_PACK_ICON } from '../components/pageIcons';
import { STAND_ICON_COMPONENTS } from '../components/standIcons';

// Each admin page loads on first visit (the roster also pulls in the mesh codec and QR encoder).
const pageLoaders: (() => Promise<unknown>)[] = [];

/**
 * A page whose code `load` fetches on its first visit (React's lazy), kept for `loadPages`; also a
 * heavy part of a page that can draw after it (the sign-in page's sample map).
 */
export function lazyPage<P extends object>(load: () => Promise<ComponentType<P>>) {
  pageLoaders.push(load);
  return lazy(() => load().then((Page) => ({ default: Page })));
}

/**
 * Loads every page's code, as a tab that has visited each page already has it. Tests load it
 * before a file's first test (src/__tests__/setup.ts), so no test's wait for a page's heading
 * also pays for compiling that page's code.
 */
export const loadPages = () => Promise.all(pageLoaders.map((load) => load()));

const MyClub = lazyPage(() => import('../pages/MyClub').then((m) => m.MyClub));
const ClubSettings = lazyPage(() => import('../pages/ClubSettings').then((m) => m.ClubSettings));
const Roster = lazyPage(() => import('../pages/Roster').then((m) => m.Roster));
const StandsAndZones = lazyPage(() =>
  import('../pages/StandsAndZones').then((m) => m.StandsAndZones),
);
const Harvests = lazyPage(() => import('../pages/Harvests').then((m) => m.Harvests));
const MapPacks = lazyPage(() => import('../pages/MapPacks').then((m) => m.MapPacks));
const Billing = lazyPage(() => import('../pages/Billing').then((m) => m.Billing));
const Operator = lazyPage(() => import('../pages/Operator').then((m) => m.Operator));

export interface AdminPage {
  path: AdminPagePath;
  /** The page's name: its title and its nav item on desktop. */
  label: string;
  /** The start of `label` that the phone tab bar shows (its 13 px labels share the width). */
  shortLabel?: string;
  icon: LucideIcon;
  /** On phones the page sits in the More sheet, not in the tab bar. */
  inMore?: boolean;
  /**
   * In the More sheet, the row under the club's own (Club settings), not in its list of pages.
   * Implies `inMore`.
   */
  clubRow?: boolean;
  /**
   * In the sidebar's Club plan group (the club's plan, never the person's account); the rest are
   * in its Club group.
   */
  plan?: boolean;
  /** The map is the page: no content column or padding (the page lays itself out). */
  bleed?: boolean;
  /**
   * Operators only (the product owner, never a club role): its own sidebar group and More sheet
   * section, shown only once the club API says the account is one. Implies `inMore`.
   */
  operator?: boolean;
  /**
   * Its placeholder while its code loads, in its own layout (UI review 2026-12-08: blank for
   * about 1.5 s): its header's place, then the shapes its Loadable shows while its data loads.
   */
  skeleton: LoadingLayout;
  render: (api: ClubApi) => ReactNode;
}

/**
 * Pages reachable once signed in, in navigation order (hash routes: no server rewrites): the
 * sidebar's Club group, then its Club plan group, then (for operators only) the Operator group.
 * My club is the map, with Club settings (the gear) under it; Stands and zones wears the tree stand's icon (TreePine, as in the mockups);
 * Harvests is ClipboardList, never Crosshair.
 */
export const PAGES = [
  {
    path: 'club',
    skeleton: 'club',
    label: ADMIN_PAGES.club,
    icon: MapIcon,
    bleed: true,
    render: (api: ClubApi) => <MyClub api={api} />,
  },
  {
    path: 'settings',
    skeleton: 'settings',
    label: ADMIN_PAGES.settings,
    icon: Settings,
    inMore: true,
    clubRow: true,
    render: (api: ClubApi) => <ClubSettings api={api} />,
  },
  {
    path: 'roster',
    skeleton: 'table',
    label: ADMIN_PAGES.roster,
    icon: Users,
    render: (api: ClubApi) => <Roster api={api} />,
  },
  {
    path: 'stands',
    skeleton: 'places',
    label: ADMIN_PAGES.stands,
    shortLabel: 'Stands',
    icon: STAND_ICON_COMPONENTS.TreePine,
    bleed: true,
    render: (api: ClubApi) => <StandsAndZones api={api} />,
  },
  {
    path: 'harvests',
    skeleton: 'stats',
    label: ADMIN_PAGES.harvests,
    icon: ClipboardList,
    render: (api: ClubApi) => <Harvests api={api} />,
  },
  {
    path: 'maps',
    skeleton: 'table',
    label: ADMIN_PAGES.maps,
    icon: MAP_PACK_ICON,
    inMore: true,
    render: (api: ClubApi) => <MapPacks api={api} />,
  },
  {
    path: 'billing',
    skeleton: 'billing',
    label: ADMIN_PAGES.billing,
    icon: CreditCard,
    inMore: true,
    plan: true,
    render: (api: ClubApi) => <Billing api={api} />,
  },
  {
    path: 'operator',
    skeleton: 'table',
    label: ADMIN_PAGES.operator,
    icon: ShieldUser,
    inMore: true,
    operator: true,
    render: (api: ClubApi) => <Operator api={api} />,
  },
] as const satisfies readonly AdminPage[];

export type PagePath = (typeof PAGES)[number]['path'];

/** The phone tab bar's pages, before its More (the rest sit in the More sheet). */
export const TAB_PAGES = PAGES.filter((p) => !('inMore' in p));

/** A page only operators see (`operator`). */
export const isOperatorPage = (page: AdminPage | undefined): boolean => page?.operator === true;

/** The map is the page (`bleed`): the shell gives it no content column. */
export const bleeds = (page: AdminPage | undefined): boolean => page?.bleed === true;

/** The first page: no hash, and where sign-out returns to. */
export const HOME_PATH: PagePath = PAGES[0].path;

/** A page's hash link: `#/roster`. */
export const pageHref: (path: PagePath) => string = adminPageHash;

/** The page the hash names; no hash is the first page, and an unknown one is null (Page not found). */
export function currentPath(): PagePath | null {
  const hash = window.location.hash.replace(/^#\/?/, '');
  if (hash === '') return HOME_PATH;
  return PAGES.find((p) => p.path === hash)?.path ?? null;
}
