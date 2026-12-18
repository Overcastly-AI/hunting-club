import { SECOND_MS } from '../time';

// The slice of `fetch` the shared clients use. Injected, so the same code runs in
// React Native, the browser and Node tests without DOM type dependencies.

export interface HttpResponse {
  readonly status: number;
  text(): Promise<string>;
}

export type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string; signal?: AbortSignal },
) => Promise<HttpResponse>;

/**
 * How long the shared clients (the club API, Cognito sign-in) wait for one request, its answer
 * read in full, before giving up as no connection: a queued edit stays queued, a sign-in can be
 * tried again, and nothing shows "Saving…" or "Signing in…" for minutes on weak signal.
 */
export const REQUEST_TIMEOUT_MS = 20 * SECOND_MS;

/** Thrown by withDeadline when the work took longer than allowed. */
export class DeadlinePassed extends Error {
  constructor() {
    super('no answer in time');
    this.name = 'DeadlinePassed';
  }
}

/**
 * Runs `work` for at most `ms`: then its signal aborts (a fetch given it stops) and this rejects
 * with DeadlinePassed, even if the work ignores the signal. Weak signal in the field can leave a
 * request open for minutes; nothing waits on one that long.
 */
export async function withDeadline<T>(
  ms: number,
  work: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new DeadlinePassed());
    }, ms);
  });
  try {
    return await Promise.race([work(controller.signal), late]);
  } finally {
    clearTimeout(timer);
  }
}

/** Parses a JSON body; empty bodies are undefined. */
export async function readJson(res: HttpResponse): Promise<unknown> {
  const text = await res.text();
  return text ? (JSON.parse(text) as unknown) : undefined;
}
