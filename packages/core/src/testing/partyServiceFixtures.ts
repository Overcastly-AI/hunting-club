// Set-up shared by core's party service tests. Not for production code.

import { PartyService } from '../partyService';
import { MemoryPartyStore } from '../partyStore';
import { party } from './party';

/** Four radios, each on its own private channel, each phone with a PartyService. */
export async function fourHunters() {
  const { phones, air } = await party({ size: 4, separateChannels: true });
  const hunters = phones.map((p) => {
    const store = new MemoryPartyStore();
    return { ...p, store, party: new PartyService(p.ctx, { store }) };
  });
  return { hunters, air };
}
