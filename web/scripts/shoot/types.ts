// The shot list's types, the themes each shot is taken in and the Playwright surface used.
import { type CoverageCheck, type Rect } from '@huntclub/design';

export interface Viewport {
  /** In the file name: the width, or the phone's name. */
  name: string;
  width: number;
  height: number;
  /** A phone with touch (isMobile: the page can be pinch-zoomed, as Safari can). */
  touch?: boolean;
  /** Only these pages are shot here (default: every page). */
  pages?: readonly string[];
}

/** File name word for each stored theme preference. */
export const THEMES = { dark: 'dark', light: 'daylight' } as const;

export interface Shot {
  name: string;
  scenario: string;
  hash: string;
  /** What shows once the page is up (default: the page's h1). */
  ready?: string;
  /** Runs after the page settles, before the checks (e.g. opens a dialog). */
  act?: (page: Page) => Promise<void>;
  /** Only these widths and themes (default: every one). States beyond the main one are shot once. */
  only?: readonly (readonly [number, keyof typeof THEMES])[];
  /** Where the browser says it is (granted), for "My location". */
  geolocation?: { latitude: number; longitude: number; accuracy?: number };
  /** My club's map chrome: measured, and with `budget` failing the run above the budget. */
  coverage?: CoverageCheck;
  /** Checks of this state after `act`, adding what is wrong to `problems`. */
  check?: (page: Page, label: string, problems: string[]) => Promise<void>;
  /** Only these viewports, each in both themes (default: VIEWPORTS, the phones dark only). */
  viewports?: readonly Viewport[];
  /** The address after ADMIN_PATH (default: the demo scenario and the hash). */
  path?: string;
  /** The window only, not the whole page (a sheet or menu over the page; default: the whole page). */
  windowOnly?: boolean;
}

/** A shot's check, as a check function on its own (never absent). */
export type ShotCheck = NonNullable<Shot['check']>;

/** The Playwright surface used here (the package is loaded from NODE_PATH at run time). */
export interface Page {
  goto(url: string): Promise<unknown>;
  touchscreen: { tap(x: number, y: number): Promise<void> };
  waitForLoadState(state: 'networkidle'): Promise<void>;
  mouse: {
    click(x: number, y: number): Promise<void>;
  };
  locator(selector: string): { click(): Promise<void>; hover(): Promise<void> };
  waitForSelector(selector: string): Promise<unknown>;
  waitForFunction(fn: string, arg: undefined, options: { timeout: number }): Promise<unknown>;
  waitForTimeout(ms: number): Promise<void>;
  evaluate<T>(fn: string | (() => T)): Promise<T>;
  screenshot(options: { path: string; fullPage: boolean }): Promise<unknown>;
  screenshot(options: { clip: Rect }): Promise<Buffer>;
  getByRole(
    role: string,
    options: { name: string | RegExp },
  ): { click(): Promise<void>; fill(value: string): Promise<void> };
  keyboard: { press(key: string): Promise<void> };
  close(): Promise<void>;
}

/** A Chrome DevTools Protocol session (real touch events). */
export interface Cdp {
  send(method: string, params: object): Promise<unknown>;
}
