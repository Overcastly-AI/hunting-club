// The field groups every club entity's stored shape shares (club.ts): its timestamps, and how
// stored names and notes are read.

import { CLUB_NAME_MAX, PLACE_NAME_MAX } from '../limits';
import { SPECIES_MAX, storedNotesSchema, timestampSchema, trimmedText } from '../fields';

export const timestamps = { createdAt: timestampSchema, updatedAt: timestampSchema };

/** How stored names and notes are read: trimmed and capped, nothing more (see the header). */
export const storedText = {
  club: { name: trimmedText(CLUB_NAME_MAX) },
  place: { name: trimmedText(PLACE_NAME_MAX), notes: storedNotesSchema.optional() },
  harvest: { species: trimmedText(SPECIES_MAX), notes: storedNotesSchema.optional() },
};
