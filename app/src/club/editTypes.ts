/** The shapes of a club admin's queued edits (edits.ts) and their outbox keys. */
import type {
  ClubDetails,
  Polygon,
  PropertyFields,
  StandCreate,
  ZoneCreate,
} from '@huntclub/shared';

import type { EditKind } from './refusals';

/** The admin's edits in the outbox (the name has its own sender, nameSync.ts). */
export const EDIT_KINDS = [
  'propertyLine',
  'property',
  'stand',
  'zone',
  'club',
] as const satisfies readonly EditKind[];
/** What sendQueuedEdits sends: the admin's edits and the member's harvests for the club. */
export const SENT_KINDS = [...EDIT_KINDS, 'harvest'] as const satisfies readonly EditKind[];

/** A stand's fields as the editor saves them (what the shared stand schema passed). */
export type StandFields = Pick<StandCreate, 'name' | 'type' | 'lat' | 'lon'>;
/**
 * A zone's fields as the editor saves them (what the shared zone rules passed: checkZone): its
 * name, its shape and the property it is drawn in.
 */
export type ZoneFields = Pick<ZoneCreate, 'name' | 'boundary' | 'propertyId'>;

/** The club's one line, as an app from before properties queued it (still sent if it waits). */
export type LineEdit = { boundary: Polygon };
/** The club's own details, all three at once (checkClubDetails passed them). */
export type ClubDetailsEdit = { fields: ClubDetails };
/** Not in the cloud yet: the club API creates it, under its id here (sendPlace). */
export type Pending = { create: boolean };
/**
 * A stand's or a zone's edit: its fields, or a delete (with its name, for a refusal's note). A
 * delete of a place the cloud never had (`create`) is never sent; one made while its create was
 * on the way deletes it once created.
 */
export type Deletable<F> = { fields: F; delete?: never } | { delete: true; name?: string | null };
export type StandEdit = Pending & { standId: string } & Deletable<StandFields>;
export type ZoneEdit = Pending & { zoneId: string } & Deletable<ZoneFields>;
export type PropertyEdit = Pending & { propertyId: string } & Deletable<PropertyFields>;

/** A place edit's fields: never asked of a delete (sendPlace sends a delete without them). */
export function fieldsOf<F>(edit: Deletable<F>): F {
  if (edit.delete) throw new Error('a delete has no fields');
  return edit.fields;
}

/**
 * A stand or zone this phone made offline that the club created under a different mesh id than
 * its derived one (another place claimed that first): `from` is the id this phone used on the
 * radio, `to` the club's.
 */
export type Renumbered = {
  clubId: string;
  kind: 'property' | 'stand' | 'zone';
  from: number;
  to: number;
};

/** The club's details: one row per club, each edit replacing the one waiting. */
export const clubDetailsKey = (clubId: string) => `club:${clubId}`;
export const propertyKey = (clubId: string, propertyId: string) =>
  `property:${clubId}:${propertyId}`;
export const standKey = (clubId: string, standId: string) => `stand:${clubId}:${standId}`;
export const zoneKey = (clubId: string, zoneId: string) => `zone:${clubId}:${zoneId}`;

/** The tables of the club's places on the phone. */
export type PlaceTable = 'properties' | 'stands' | 'zones';

/** The id of the place an edit is of. */
export const placeIdOf = (edit: StandEdit | ZoneEdit | PropertyEdit) =>
  'standId' in edit ? edit.standId : 'zoneId' in edit ? edit.zoneId : edit.propertyId;
