// The run's browsers: Playwright loaded from NODE_PATH, Chromium (through the session's proxy when
// there is one) and a context factory that stands in for the tile host where asked.
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { standInArchives, standInTileHost, type RoutableContext } from '../tileHostStandIn';
import { WEB } from './output';
import type { Cdp, Page } from './types';

export type Browser = { newContext(o: object): Promise<Context>; close(): Promise<void> };
export interface Engine {
  launch(o: object): Promise<Browser>;
}
/** A shot's page, with the events the run listens to. */
export type ShotPage = Page & {
  on(event: 'console', fn: (m: { text(): string; type(): string }) => void): void;
  on(
    event: 'requestfailed',
    fn: (r: { url(): string; failure(): { errorText: string } | null }) => void,
  ): void;
  on(event: 'response', fn: (r: { url(): string; status(): number }) => void): void;
};
export interface Context extends RoutableContext {
  addInitScript(script: string): Promise<void>;
  newCDPSession(page: Page): Promise<Cdp>;
  newPage(): Promise<ShotPage>;
  close(): Promise<void>;
}

/** The launched browser and what every check opens its pages with. */
export interface Run {
  browser: Browser;
  /** Launches an engine as Chromium was launched (the proxy, when there is one). */
  launch(engine: Engine): Promise<Browser>;
  /** A new context in `engine` (default: Chromium), with the tile host stood in for where asked. */
  newContext(o: object, engine?: Browser): Promise<Context>;
  playwright: { chromium: Engine; webkit: Engine };
}

/** Resolves a package from the web workspace (and NODE_PATH, the preinstalled Playwright). */
export const load = createRequire(join(WEB, 'package.json'));

export async function launchRun(): Promise<Run> {
  // Loaded by name at run time, from NODE_PATH (the preinstalled copy), never bundled.
  const playwright = load(['play', 'wright'].join('')) as {
    chromium: Engine;
    webkit: Engine;
  };
  // Live USGS tiles go out through the session's proxy when there is one; the demo stays local.
  const proxy = process.env.HTTPS_PROXY ?? process.env.https_proxy;
  const launch = (engine: Engine) =>
    engine.launch(proxy ? { proxy: { server: proxy, bypass: '127.0.0.1,localhost' } } : {});
  const browser = await launch(playwright.chromium);
  const archives = standInArchives(process.env);
  const newContext = async (o: object, engine: Browser = browser) => {
    const context = await engine.newContext(o);
    if (archives.size > 0) await standInTileHost(context, archives);
    return context;
  };
  return { browser, launch, newContext, playwright };
}
