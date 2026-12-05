import { PartyError, PartyFullError } from '@huntclub/core';
import { ChannelUrlError } from '@huntclub/mesh';

import { partyCopy } from './copy';

/** Joining failed because this phone is in another party: the scan offers Leave and join. */
export const isAlreadyInParty = (error: unknown): boolean =>
  error instanceof PartyError && error.code === 'already-in-party';

/** What to tell the hunter when joining a party from a scanned code fails (club codes go to the club join screen). */
export function joinErrorText(error: unknown): string {
  const copy = partyCopy.scan;
  if (error instanceof PartyFullError) return copy.full(error.limit);
  if (error instanceof ChannelUrlError) return copy.notACode;
  if (isAlreadyInParty(error)) return copy.alreadyInParty;
  return copy.failed;
}
