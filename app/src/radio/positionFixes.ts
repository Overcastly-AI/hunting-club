import type { LatLon, MeshClient, PhonePosition } from '@huntclub/mesh';
import { isFreshAt } from '@huntclub/shared';

import { nodePosition } from '../map/meshMapData';
import type { RadioServicesOptions } from './radioServicesOptions';

/** A position and when it was taken (phone clock, ms). */
export type Fix = LatLon & { at: number };

/** The fresher of two fixes (either may be missing). */
const freshest = <F extends { at: number }>(a: F | undefined, b: F | undefined): F | undefined =>
  a && b ? (b.at > a.at ? b : a) : (a ?? b);

/**
 * Where we are, for RadioServices: our radio's own position record and the phone's GPS fix
 * (never asking for permission), with the freshest fix found kept as the last one.
 *
 * The phone's location is read only through `phoneFix` here (sharing it over the mesh, the zone
 * we are in, Ask for a Hand's fresher pin), and only while `mayReadPhone`: on screen and checked
 * in or asking for a hand; in the background the phone is asked only while our Ask for a Hand is
 * open, and there it usually gets no fresh fix (see `mayReadPhone`).
 */
export class PositionFixes {
  /** The freshest fix the phone found (ours or the phone's), for where a check-in is. */
  last: Fix | undefined;

  constructor(
    private readonly client: MeshClient,
    private readonly options: Pick<RadioServicesOptions, 'now' | 'phoneFix' | 'away'>,
    /** The services were disposed: nothing found after that is kept. */
    private readonly isDisposed: () => boolean,
    /** Whether we are checked in, and whether our own Ask for a Hand is open. */
    private readonly state: { checkedIn: () => boolean; helpOpen: () => boolean },
  ) {}

  /** The app is on screen (`away`, the app's AppState: the same on iOS and Android). */
  private onScreen(): boolean {
    return !(this.options.away?.isAway() ?? false);
  }

  /**
   * Whether the phone's location may be read now. On screen: while checked in or asking for a
   * hand. In the background (phone pocketed, screen locked): never, since positions then come
   * from the radio's own GPS (docs/SPEC.md "Personal radio"), except while our own Ask for a Hand
   * is open. That is the safety path: SPEC rule 7 has Ask for a Hand share our exact location while
   * it is open, and under canopy the radio may have no fresh GPS fix of its own. Even then the
   * phone is read only when the radio has none (LocationShare, and findFix below).
   *
   * That background read is best effort and usually finds nothing: the app has no background
   * location permission. iOS has only When In Use (NSLocationWhenInUseUsageDescription, no
   * `location` background mode), and Android has no ACCESS_BACKGROUND_LOCATION and its foreground
   * service is `connectedDevice`, not `location`. So on iOS and on Android 10+ the phone answers
   * at best its last known fix, which `isFresh` drops when it is old. Adding a background
   * permission is the owner's decision (docs/PLAY_DATA_SAFETY.md, TO CONFIRM 7), on both platforms.
   */
  private mayReadPhone(): boolean {
    const { checkedIn, helpOpen } = this.state;
    return (this.onScreen() && (checkedIn() || helpOpen())) || helpOpen();
  }

  /**
   * A fix taken at `at` still says where we are: the one freshness rule for positions
   * (@huntclub/shared isFreshAt, a fresh ring on the map).
   */
  private isFresh(at: number): boolean {
    return isFreshAt(at, this.options.now?.() ?? Date.now());
  }

  /** Our radio's own position record, however old (under Zone only nothing refreshes it). */
  private radioFix(): Fix | undefined {
    const mine = this.client.nodes.get(this.client.myNodeNum);
    const at = mine ? nodePosition(mine) : undefined;
    return at && { lat: at.lat, lon: at.lon, at: at.heardAt };
  }

  /** Our radio's own fresh GPS fix, if it has one. */
  ownFix(): Fix | undefined {
    const fix = this.radioFix();
    return fix && this.isFresh(fix.at) ? fix : undefined;
  }

  /**
   * Where we are now for where a check-in or harvest is: our radio's fresh fix, else the freshest
   * the phone found (never waited for). None: no fix yet.
   */
  here(): LatLon | undefined {
    const fix = this.ownFix() ?? this.last;
    return fix && { lat: fix.lat, lon: fix.lon };
  }

  /** The freshest position we have, however old: the radio's record or the phone's last fix. */
  latestFix(): Fix | undefined {
    return freshest(this.radioFix(), this.last);
  }

  /**
   * The phone's current fix, without ever asking for permission (null: not allowed, none, or not
   * `mayReadPhone`, when the phone is not asked at all). A fresh one is kept as the last fix,
   * newer than any kept before.
   */
  async phoneFix(): Promise<PhonePosition | null> {
    if (!this.mayReadPhone()) return null;
    const phone = (await this.options.phoneFix?.().catch(() => null)) ?? null;
    if (phone && this.isFresh(phone.time) && !this.isDisposed()) {
      this.last = freshest(this.last, { lat: phone.lat, lon: phone.lon, at: phone.time });
    }
    return phone;
  }

  /**
   * Looks for a fresh fix: the radio's own, else the phone's GPS (with `askPhone` and on screen,
   * the phone's too, the fresher of the two). Kept as the last fix.
   */
  async findFix({ askPhone = false } = {}): Promise<Fix | undefined> {
    let fix = this.ownFix();
    // In the background the phone is asked only when the radio has no fresh fix (mayReadPhone).
    if (!fix || (askPhone && this.onScreen())) {
      const phone = await this.phoneFix();
      if (phone && this.isFresh(phone.time))
        fix = freshest(fix, { lat: phone.lat, lon: phone.lon, at: phone.time });
    }
    if (fix && !this.isDisposed()) this.last = freshest(this.last, fix);
    return fix;
  }
}
