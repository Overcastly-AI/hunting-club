// Set-up shared by core's party service tests. Not for production code.

import { CORE_CONFIG } from '../config';
import { resolveContext } from '../context';
import { composeParty } from '../partyParts';
import { PartyService } from '../partyService';
import { MemoryPartyStore } from '../partyStore';
import type { PartyServiceEvents, PartyServiceOptions } from '../partyTypes';
import { party, type Phone } from './party';

/** Four radios, each on its own private channel, each phone with a PartyService. */
export async function fourHunters() {
  const { phones, air } = await party({ size: 4, separateChannels: true });
  const hunters = phones.map((p) => {
    const store = new MemoryPartyStore();
    return { ...p, store, party: new PartyService(p.ctx, { store }) };
  });
  return { hunters, air };
}

/** One of PartyService's events, as its collaborators sent it. */
export type PartyEmitted = {
  [K in keyof PartyServiceEvents]: { event: K; payload: PartyServiceEvents[K] };
}[keyof PartyServiceEvents];

/**
 * PartyService's collaborators for `p`, wired as the service wires them (partyParts.ts), with what
 * they emit. Nothing listens to the radio: tests hand the roster what it hears.
 */
export function partyParts(
  p: Phone,
  opts: Omit<PartyServiceOptions, 'store'> & { store?: MemoryPartyStore } = {},
) {
  const store = opts.store ?? new MemoryPartyStore();
  const emitted: PartyEmitted[] = [];
  const parts = composeParty(
    { ...opts, store },
    {
      ctx: resolveContext(p.ctx),
      config: { ...CORE_CONFIG.party, ...opts.config },
      emit: (event, payload) => emitted.push({ event, payload } as PartyEmitted),
    },
  );
  return { ...parts, store, emitted };
}
