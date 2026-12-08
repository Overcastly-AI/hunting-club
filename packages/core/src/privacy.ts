/**
 * Location privacy on this phone (docs/SPEC.md "Location privacy"): the club's location policy as
 * this phone knows it, the hunter's Show my exact location, and whether their Ask for a Hand is
 * open. The rules themselves (what a hunter shares, when the radio sends positions, narrow at
 * once and widen at the next check-in) are @huntclub/shared locationPrivacy.ts; this only holds
 * the inputs and says when they change, so the check-in, the radio profile and the phone's own
 * fix follow at once.
 *
 * A free party has no policy: it shares exact location (the default here).
 */
import { Emitter } from '@huntclub/mesh';
import { DEFAULT_LOCATION_POLICY, type LocationPolicy } from '@huntclub/shared';

export interface LocationPrivacyState {
  /** The club's location policy as this phone last learned it (sync, Club QR code, the mesh). */
  policy: LocationPolicy;
  /** Show my exact location (under Zone only): the hunter's own choice, on this phone only. */
  showExact: boolean;
  /** Our Ask for a Hand is open: exact location goes out whatever the policy (safety). */
  helpOpen: boolean;
}

export class LocationPrivacy extends Emitter<{ change: LocationPrivacyState }> {
  private state: LocationPrivacyState;

  constructor(initial: Partial<LocationPrivacyState> = {}) {
    super();
    this.state = {
      policy: initial.policy ?? DEFAULT_LOCATION_POLICY,
      showExact: initial.showExact ?? false,
      helpOpen: initial.helpOpen ?? false,
    };
  }

  get current(): LocationPrivacyState {
    return { ...this.state };
  }

  get policy(): LocationPolicy {
    return this.state.policy;
  }

  get showExact(): boolean {
    return this.state.showExact;
  }

  get helpOpen(): boolean {
    return this.state.helpOpen;
  }

  setPolicy(policy: LocationPolicy): void {
    this.set({ policy });
  }

  setShowExact(showExact: boolean): void {
    this.set({ showExact });
  }

  setHelpOpen(helpOpen: boolean): void {
    this.set({ helpOpen });
  }

  private set(patch: Partial<LocationPrivacyState>): void {
    const next = { ...this.state, ...patch };
    const s = this.state;
    if (
      next.policy === s.policy &&
      next.showExact === s.showExact &&
      next.helpOpen === s.helpOpen
    ) {
      return;
    }
    this.state = next;
    this.emit('change', this.current);
  }
}
