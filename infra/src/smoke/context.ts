// What every smoke check shares: the fetch it uses, the results it adds to, and the pages
// earlier checks read for later ones.
import type { CloudEnvironment } from '@huntclub/shared/cloud';
import type { EnvConfig } from '../../config';

/** The part of fetch the checks use (Node's global fetch fits). */
export type SmokeFetch = (
  url: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string; redirect?: 'manual' },
) => Promise<{
  status: number;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
}>;

export interface SmokeResult {
  name: string;
  ok: boolean;
  detail: string;
  /**
   * Not run because the environment is not configured for it yet (a config gate, not a failure):
   * printed as NOTE. Only the site forms use it, until their Function URL is in CLOUD_ENVIRONMENTS.
   */
  notConfigured?: true;
}

export interface SmokeContext {
  readonly config: EnvConfig;
  readonly cloud: CloudEnvironment;
  readonly fetch: SmokeFetch;
  /** The site's origin. */
  readonly site: string;
  /** What earlier checks read, for later ones: the home page, its icon link, the admin page. */
  readonly pages: { home: string; icon: string; admin: string };
  /** Runs one named check: PASS with what `run` returns, FAIL with what it throws. */
  readonly check: (name: string, run: () => string | Promise<string>) => Promise<void>;
  /** Adds a result that no check ran (an endpoint not in CLOUD_ENVIRONMENTS). */
  readonly report: (result: SmokeResult) => void;
}

/** One check (or one check per item of a list), run in the order the runner lists them. */
export type SmokeCheck = (ctx: SmokeContext) => Promise<void>;

/** Fails the check with `message` unless `condition` holds. */
export const expect = (condition: boolean, message: string) => {
  if (!condition) throw new Error(message);
};

export const isMissing = (status: number) => status === 404;

/** An origin no endpoint may allow (reserved TLD: never a real site). */
export const FOREIGN_ORIGIN = 'https://smoke.invalid';
