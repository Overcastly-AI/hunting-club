/**
 * Party persistence port. The app implements PartyStore (SQLite for the
 * roster, secure storage for the join link, which holds the channel key);
 * core never touches storage directly.
 */

import { promised } from '@huntclub/shared';

export interface PartyMember {
  /** Meshtastic node number. */
  node: number;
  /** First and last time we heard this radio on the party channel (ms). */
  firstHeard: number;
  lastHeard: number;
}

export interface StoredParty {
  id: string;
  /**
   * The party's join link (app form). It contains the channel key: keep it
   * in secure storage and never log it.
   */
  joinLink: string;
  role: 'creator' | 'member';
  /** When we created or joined (ms). */
  joinedAt: number;
  /** Party channel index on our radio (0: a free party is the primary channel). */
  channelIndex: number;
  /** Other members heard on the party channel (not us). */
  members: PartyMember[];
  /**
   * We left this party, but our radio may still hold its channels (it was not linked, or did not
   * take the change): the next radio setup moves it off them, then the party is cleared
   * (PartyService.leave). Never shown as the current party.
   */
  leaving?: true;
}

export interface PartyStore {
  load(): Promise<StoredParty | null>;
  save(party: StoredParty): Promise<void>;
  clear(): Promise<void>;
}

/** In-memory PartyStore for tests and previews. */
export class MemoryPartyStore implements PartyStore {
  saves = 0;
  constructor(private party: StoredParty | null = null) {}

  load(): Promise<StoredParty | null> {
    return promised(() => this.party && structuredCopy(this.party));
  }

  save(party: StoredParty): Promise<void> {
    return promised(() => {
      this.saves++;
      this.party = structuredCopy(party);
    });
  }

  clear(): Promise<void> {
    return promised(() => {
      this.party = null;
    });
  }
}

const structuredCopy = (p: StoredParty): StoredParty => ({
  ...p,
  members: p.members.map((m) => ({ ...m })),
});
