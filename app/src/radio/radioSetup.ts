import {
  ChannelApplyError,
  PartyError,
  radioHasChannelSet,
  type PartyService,
} from '@huntclub/core';
import type { ChannelSet, MeshClient, Unsubscribe } from '@huntclub/mesh';

/**
 * How putting the hunt radio profile on the radio went: it matched ('already'), it was written
 * ('applied'), a hidden club's channel was taken off ('removed'), the radio has no region for the
 * hunter to set ('region-unset'), or it did not take ('failed': tried again at the next connect
 * and on retryRadioSetup()). 'checking' while it runs.
 */
export type RadioSetupStatus =
  'checking' | 'already' | 'applied' | 'removed' | 'failed' | 'region-unset';
export type ChannelOutcome = Exclude<RadioSetupStatus, 'checking'>;

/** Automatic tries (each connect) after which only retryRadioSetup() tries again. */
const RADIO_SETUP_AUTO_TRIES = 3;

type RadioSetupDeps = {
  client: MeshClient;
  party: PartyService;
  /** The saved party put back (PartyService.restore): channel changes wait for it. */
  restored: Promise<unknown>;
  /** Hidden clubs' channels to take off the radio, as the services follow them now. */
  hidden: () => readonly ChannelSet[];
  isDisposed: () => boolean;
  /** The status changed (RadioServices emits 'change'). */
  onChange: () => void;
};

/**
 * Puts the hunt radio profile on the radio for RadioServices: at the start, at every connect
 * (until it has failed RADIO_SETUP_AUTO_TRIES times in a row), after a club reload and on the Club
 * tab's "Try again", one check after another.
 */
export class RadioProfileSetup {
  /**
   * Settles once the radio carries the hunt radio profile (or failed: the radio keeps its old
   * settings): the account's club put on, a hidden club's taken off, role, position settings
   * and sharing. Checked again at every connect and after setClub(), one after another.
   */
  clubChannel: Promise<ChannelOutcome> = Promise.resolve('already');
  /** The last outcome of clubChannel, for the Club tab's radio status. */
  status: RadioSetupStatus = 'checking';
  private failedTries = 0;
  private readonly offReady: Unsubscribe;

  constructor(private readonly deps: RadioSetupDeps) {
    this.settle();
    // Every connect (a reconnect, the radio back from a reboot): check the profile again.
    this.offReady = deps.client.on('ready', () => {
      if (this.failedTries < RADIO_SETUP_AUTO_TRIES) this.settle();
    });
  }

  /** The Club tab's "Try again": checks and writes the radio profile now. */
  retry(): Promise<ChannelOutcome> {
    this.failedTries = 0;
    this.settle();
    return this.clubChannel;
  }

  /**
   * The account's own club replaces whatever the radio had; with none, a hidden club's
   * channel is taken off so only the party's is used. Runs after the check before it.
   */
  settle(): void {
    const hidden = this.deps.hidden();
    this.setStatus('checking');
    this.clubChannel = this.clubChannel
      .then(() => this.ensureProfile(hidden))
      .then((outcome) => {
        this.failedTries = outcome === 'failed' ? this.failedTries + 1 : 0;
        this.setStatus(outcome);
        return outcome;
      });
  }

  dispose(): void {
    this.offReady();
  }

  private setStatus(status: RadioSetupStatus): void {
    if (this.deps.isDisposed() || this.status === status) return;
    this.status = status;
    this.deps.onChange();
  }

  /**
   * Brings the radio to the hunt profile (PartyService.applyProfile: the account's club with a
   * saved party at its slot, role CLIENT, position settings, sharing while checked in), writing
   * only what differs. A radio still on a hidden club's channel moves to the party's own channels
   * first (PartyService.reprovision).
   */
  private async ensureProfile(hidden: readonly ChannelSet[]): Promise<ChannelOutcome> {
    const { client, party } = this.deps;
    try {
      await this.deps.restored;
      await client.settled();
      if (this.deps.isDisposed()) return 'already';
      if (hidden.some((set) => radioHasChannelSet(client, set))) {
        await party.reprovision();
        return 'removed';
      }
      if (party.radioMatchesProfile()) return 'already';
      await party.applyProfile();
      return 'applied';
    } catch (error) {
      const code =
        error instanceof PartyError || error instanceof ChannelApplyError ? error.code : undefined;
      return code === 'region-unset' ? 'region-unset' : 'failed';
    }
  }
}
