/**
 * PartyService's collaborators, made and wired to each other (partyService.ts). Each owns its
 * state and reaches the others only through the small interface its constructor takes.
 */
import type { CoreConfig } from './config';
import type { ResolvedContext } from './context';
import { FREE_PARTY_MAX_MEMBERS } from './party';
import { PartyChangeLock } from './partyChangeLock';
import { LeftParty } from './partyLeaving';
import { PartyRadio } from './partyRadio';
import { PartyRestore } from './partyRestore';
import { PartyRoster, type PartyEmit } from './partyRoster';
import type { PartyServiceOptions } from './partyTypes';

export interface PartyParts {
  /** The party held and its roster. */
  readonly roster: PartyRoster;
  /** The party's channels on our radio. */
  readonly radio: PartyRadio;
  /** A party we left whose channels our radio may still hold. */
  readonly left: LeftParty;
  /** One party change at a time. */
  readonly lock: PartyChangeLock;
  /** Putting the saved party back. */
  readonly restorer: PartyRestore;
}

/** What the service itself gives its parts. */
export interface PartyShell {
  readonly ctx: ResolvedContext;
  readonly config: CoreConfig['party'];
  /** PartyService's own events. */
  readonly emit: PartyEmit;
}

/** The party's size cap: none (null) inside a club, else the free party's (or the one given). */
export const partyCap = (opts: PartyServiceOptions): number | null =>
  opts.clubChannelSet ? null : (opts.maxMembers ?? FREE_PARTY_MAX_MEMBERS);

export function composeParty(opts: PartyServiceOptions, shell: PartyShell): PartyParts {
  const { ctx, config, emit } = shell;
  const { store } = opts;
  const roster = new PartyRoster({ ctx, store, config, maxMembers: partyCap(opts), emit });
  const radio = new PartyRadio(ctx, opts);
  const left = new LeftParty({ client: ctx.client, store, roster, radio, emit });
  const restorer = new PartyRestore({
    store,
    partyChannel: radio.partyChannel,
    roster,
    left,
    emit,
    reportError: opts.reportError ?? (() => undefined),
  });
  return { roster, radio, left, lock: new PartyChangeLock(), restorer };
}
