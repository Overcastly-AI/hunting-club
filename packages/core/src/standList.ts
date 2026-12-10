/**
 * The club's stand list version over the mesh (docs/SPEC.md "StandListVersion": a version number
 * and the club's location policy; the full list syncs via cloud). After an admin's stand or zone edit reaches the club, the
 * admin's phone says so on the club channel; another member's phone that hears a version newer
 * than its own copy of the list knows to sync (or, with no signal, that its map is behind).
 *
 * The version is when the edit reached the club (unix seconds, the sender's clock); a phone's own
 * copy is as new as its last club sync. Two phones' clocks differ a little: a version heard a
 * moment after a sync is taken as newer (one extra sync), never the other way round.
 *
 * The policy rides along so a phone offline learns a change to Zone only from the mesh, and
 * narrows at once: Zone only from a version at least as new as this phone's, any other policy
 * only from a newer one. A stale or replayed version older than what this phone holds is ignored.
 */
import {
  AppMessageType,
  Emitter,
  LOCATION_SHARE_CODES,
  LOCATION_SHARE_KEYS,
  randomUint32,
  type SendHandle,
  type StandListVersion,
  type Unsubscribe,
} from '@huntclub/mesh';
import type { LocationPolicy } from '@huntclub/shared';
import {
  RADIO_NOT_CONNECTED,
  resolveContext,
  unixSeconds,
  type CoreContext,
  type ResolvedContext,
} from './context';

/** The message that says the club's list (and policy) changed at `changedAtMs`. */
export function standListVersionMessage(
  changedAtMs: number,
  base: Pick<StandListVersion, 'id' | 'sender' | 'time'>,
  policy?: LocationPolicy,
): StandListVersion {
  return {
    type: AppMessageType.StandListVersion,
    ...base,
    version: unixSeconds(changedAtMs),
    ...(policy ? { policy: LOCATION_SHARE_CODES[policy] } : {}),
  };
}

export interface StandListEvents {
  /** Another phone's version, newer than this phone's list: sync it. */
  newer: { version: number; sender: number };
  /**
   * The club's location policy as another phone said it, with a version newer than this phone's
   * list (or, for Zone only, as new: narrowing never waits). An older version's policy is stale.
   */
  policy: { policy: LocationPolicy; version: number; sender: number };
}

/** Says and hears the club's stand list version on the club channel. */
export class StandListWatch extends Emitter<StandListEvents> {
  private readonly ctx: ResolvedContext;
  private readonly off: Unsubscribe;
  /** The newest version this phone has or has heard (unix seconds). */
  private known = 0;

  /** `channel` is the club's radio slot: a version heard on any other is not this club's. */
  constructor(
    ctx: CoreContext,
    private readonly channel: number,
  ) {
    super();
    this.ctx = resolveContext(ctx);
    this.off = this.ctx.client.on('appMessage', ({ message, channel: heardOn, pkiEncrypted }) => {
      if (message.type !== AppMessageType.StandListVersion) return;
      // A direct message's channel says nothing about the club (MeshClient RxMeta).
      if (pkiEncrypted || heardOn !== this.channel) return;
      if (message.sender === this.ctx.client.myNodeNum) return;
      const policy = message.policy && LOCATION_SHARE_KEYS[message.policy];
      const newer = message.version > this.known;
      // Zone only narrows from the version this phone holds too (never late); a stale or
      // replayed one from before it says nothing about the policy now.
      if (policy && (newer || (policy === 'zone' && message.version === this.known))) {
        this.emit('policy', { policy, version: message.version, sender: message.sender });
      }
      if (!newer) return;
      // Once: the same change said again (another link, another admin's phone) is not news.
      this.known = message.version;
      this.emit('newer', { version: message.version, sender: message.sender });
    });
  }

  /** This phone's list is as new as `syncedAtMs` (its last club sync). Never goes back. */
  setSyncedAt(syncedAtMs: number): void {
    this.known = Math.max(this.known, unixSeconds(syncedAtMs));
  }

  /**
   * Says the club's list (or its policy) changed at `changedAtMs`, with the club's policy now.
   * Throws if the radio isn't connected.
   */
  announce(changedAtMs: number, policy?: LocationPolicy): SendHandle {
    const { client, random, now } = this.ctx;
    if (!client.myNodeNum) throw new Error(RADIO_NOT_CONNECTED);
    const message = standListVersionMessage(
      changedAtMs,
      { id: randomUint32(random), sender: client.myNodeNum, time: unixSeconds(now()) },
      policy,
    );
    this.known = Math.max(this.known, message.version);
    return client.sendAppMessage(message, { channel: this.channel });
  }

  dispose(): void {
    this.off();
  }
}
