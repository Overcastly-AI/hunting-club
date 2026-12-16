import { PartyError, PartyFullError } from '@huntclub/core';
import { ChannelUrlError } from '@huntclub/mesh';

import { radioCopy } from '../radio/copy';
import { partyCopy } from './copy';

/** Joining failed because this phone is in another party: the scan offers Leave and join. */
export const isAlreadyInParty = (error: unknown): boolean =>
  error instanceof PartyError && error.code === 'already-in-party';

/** Refused because the club isn't on the radio yet: a party would take the club's place (R7). */
const needsClubCode = (error: unknown): boolean =>
  error instanceof PartyError && error.code === 'club-channels-missing';

/**
 * The radio has no LoRa region (the app never guesses one): the radio status's words, which send
 * the hunter to Advanced radio settings to set it.
 */
const needsRegion = (error: unknown): boolean =>
  error instanceof PartyError && error.code === 'region-unset';

/** What to tell the hunter when starting a party fails. */
export function startErrorText(error: unknown): string {
  if (needsRegion(error)) return radioCopy.setup.needsSetting;
  return needsClubCode(error) ? partyCopy.clubCodeFirst : partyCopy.step.failed;
}

/** What to tell the hunter when joining a party from a scanned code fails (club codes go to the club join screen). */
export function joinErrorText(error: unknown): string {
  const copy = partyCopy.scan;
  if (error instanceof PartyFullError) return copy.full(error.limit);
  if (error instanceof ChannelUrlError) return copy.notACode;
  if (isAlreadyInParty(error)) return copy.alreadyInParty;
  if (needsClubCode(error)) return partyCopy.clubCodeFirst;
  if (needsRegion(error)) return radioCopy.setup.needsSetting;
  return copy.failed;
}
