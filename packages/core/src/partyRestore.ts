/**
 * Putting the saved party back (PartyService.restore, partyService.ts): at app start and every
 * account switch, which rebuilds the service. A party saved on another channel slot (made inside a
 * club this account no longer has, or before joining one) is moved to this service's slot and
 * saved at once, so it never listens on, or sends to, the old club's slot. A failure is reported,
 * never thrown, and `restored` settles however it ended.
 */
import type { LeftParty } from './partyLeaving';
import type { PartyEmit, PartyRoster } from './partyRoster';
import type { PartyStore } from './partyStore';
import { PartyRestoreError, type PartyView } from './partyTypes';

/** What putting the saved party back runs on. */
export interface PartyRestoreDeps {
  readonly store: Pick<PartyStore, 'load' | 'save'>;
  /** Our party's channel slot (PartyRadio.partyChannel). */
  readonly partyChannel: number;
  readonly roster: Pick<PartyRoster, 'hold' | 'current'>;
  readonly left: Pick<LeftParty, 'restore'>;
  readonly emit: PartyEmit;
  /** Told when the saved party could not be read or rewritten (the app's error log). */
  readonly reportError: (error: PartyRestoreError) => void;
}

export class PartyRestore {
  private settleRestored!: (party: PartyView | null) => void;
  private failRestored!: (error: PartyRestoreError) => void;
  /** PartyService.restored: the saved party once put back, or the PartyRestoreError. */
  readonly restored = new Promise<PartyView | null>((settle, fail) => {
    this.settleRestored = settle;
    this.failRestored = fail;
  });

  constructor(private readonly deps: PartyRestoreDeps) {
    // Handled for whoever never waits on it; those who do still see the rejection.
    this.restored.catch(() => undefined);
  }

  /** Loads the saved party as the current one (PartyService.restore). */
  async restore(): Promise<PartyView | null> {
    let restored: PartyView | null = null;
    let failure: PartyRestoreError | undefined;
    try {
      restored = await this.putBack();
    } catch (error) {
      // Not read (bad JSON, a SQLite error, a Keystore that will not decrypt), or read but not a
      // party it can show: no party, as with none saved; the hunter can start or join one.
      failure = this.reported(new PartyRestoreError('load', error));
      this.deps.roster.hold(null);
      this.deps.emit('change', null);
    } finally {
      // Settles however the restore ended: the safety keeper waits on it before it puts our
      // check-in and Ask for a Hand back and keeps saving them.
      if (failure) this.failRestored(failure);
      else this.settleRestored(restored);
    }
    return restored;
  }

  /** The saved party, at this service's slot, as the current one. */
  private async putBack(): Promise<PartyView | null> {
    const { store, partyChannel, roster, left, emit } = this.deps;
    const saved = await store.load();
    // A party we left whose channels our radio may still hold: never current again, and our
    // radio moves off them at the next radio setup (LeftParty).
    left.restore(saved);
    const party = saved?.leaving ? null : saved;
    if (party && party.channelIndex !== partyChannel) {
      party.channelIndex = partyChannel;
      // Used at its new slot even when not written: the next save writes it (or the next start).
      await store
        .save(party)
        .catch((error: unknown) => this.reported(new PartyRestoreError('save', error)));
    }
    roster.hold(party);
    const view = roster.current;
    emit('change', view);
    return view;
  }

  /** Hands a restore failure to the app; a faulty reporter never stops the restore. */
  private reported(error: PartyRestoreError): PartyRestoreError {
    try {
      this.deps.reportError(error);
    } catch {
      // The report is a convenience: the restore goes on without it.
    }
    return error;
  }
}
