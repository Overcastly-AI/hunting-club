// A club's places and harvests as zod schemas (club.ts): properties, zones, stands and harvests.

import { z } from 'zod';
import { PLACE_NAME_MAX, PROPERTY_ACRES_MAX } from '../limits';
import { DATE_PROBLEMS, HARVEST_CLOCK_SKEW_MS, isNotFuture } from '../dateBounds';
import { zoneShapeSchema, propertyLineSchema } from '../map/propertyLine';
import { derivedMeshIdSchema } from '../meshIds';
import { HarvestSexSchema, StandTypeSchema } from '../enumSchemas';
import {
  LAT_LON_PAIR_MESSAGE,
  hasLatLonPair,
  idSchema,
  latitudeSchema,
  longitudeSchema,
  meshIdSchema,
  notesSchema,
  polygonSchema,
  singleLineText,
  speciesSchema,
  timestampSchema,
  userIdSchema,
} from '../fields';

import { storedText, timestamps } from './clubRecord';

// Places: properties, zones and stands -------------------------------------------------------

const placeFields = {
  name: singleLineText(PLACE_NAME_MAX),
  notes: notesSchema.optional(),
  active: z.boolean(),
};

/** Server-owned fields of properties, stands and zones. meshId and clubId never change. */
const placeIdentity = { id: idSchema, clubId: idSchema, meshId: meshIdSchema };

/**
 * A new place made on a phone (offline or not) proposes the id the phone already gave it (its
 * UUID) and the mesh id it already used on the radio (derivedMeshId). The club API keeps the id,
 * and a create sent again with it (a lost response, a retry) returns the place as saved instead
 * of saving it twice (club-data places.ts createOnce); it keeps the mesh id unless another place
 * claimed it first. Create only; the web admin sends neither and the club API makes them.
 */
const proposedPlace = { id: idSchema.optional(), meshId: derivedMeshIdSchema.optional() };

// Properties: the club's pieces of ground (properties.ts has their rules) ----------------------

const propertyEditable = {
  name: placeFields.name,
  active: placeFields.active,
  boundary: polygonSchema,
  /** The deeded acreage the admin typed; absent = the drawn line's (propertyAcres). */
  acreage: z.number().min(0).optional(),
};

/**
 * What a client may send for a property: its line must pass the shared rule (propertyLine.ts),
 * and a typed acreage is at most PROPERTY_ACRES_MAX (stored ones are read as they are).
 */
const propertyInput = {
  ...propertyEditable,
  boundary: propertyLineSchema,
  acreage: z.number().min(0).max(PROPERTY_ACRES_MAX).optional(),
};

export const PropertySchema = z.object({
  ...placeIdentity,
  ...propertyEditable,
  name: storedText.place.name,
  ...timestamps,
});

export type Property = z.infer<typeof PropertySchema>;

export const PropertyCreateSchema = z.strictObject({
  ...propertyInput,
  active: placeFields.active.default(true),
  ...proposedPlace,
});

export type PropertyCreate = z.input<typeof PropertyCreateSchema>;

/** A rename, a redrawn line or a typed acreage; `acreage: null` goes back to the line's acres. */
export const PropertyUpdateSchema = z
  .strictObject({ ...propertyInput, acreage: propertyInput.acreage.unwrap().nullable() })
  .partial();

export type PropertyUpdate = z.input<typeof PropertyUpdateSchema>;

// Zones and stands --------------------------------------------------------------------------

/**
 * A zone (docs/SPEC.md "Properties, zones and location privacy"; were areas: the same items and
 * mesh ids): a named part of one property. `propertyId` is absent only on an area from before
 * zones in a club with no property line yet ("Not on a property yet").
 */
const zoneEditable = { ...placeFields, boundary: polygonSchema, propertyId: idSchema.optional() };

/**
 * What a client may send for a zone: its shape must pass the shared shape rule (propertyLine.ts);
 * the club API checks the rest of zoneProblem (zones.ts) against its property and neighbours. A
 * zone sent without `propertyId` (an app from before zones) gets the property it lies in.
 */
const zoneInput = { ...zoneEditable, boundary: zoneShapeSchema };

export const ZoneSchema = z.object({
  ...placeIdentity,
  ...zoneEditable,
  ...storedText.place,
  ...timestamps,
});

export type Zone = z.infer<typeof ZoneSchema>;

export const ZoneCreateSchema = z.strictObject({
  ...zoneInput,
  active: placeFields.active.default(true),
  ...proposedPlace,
});

export type ZoneCreate = z.input<typeof ZoneCreateSchema>;

export const ZoneUpdateSchema = z.strictObject(zoneInput).partial();

export type ZoneUpdate = z.input<typeof ZoneUpdateSchema>;

const standEditable = {
  ...placeFields,
  type: StandTypeSchema,
  lat: latitudeSchema,
  lon: longitudeSchema,
};

/**
 * A stand's zone is where it stands (`placeAt`), never stored. App versions from before zones
 * send and read it as `areaId`: the club API takes it and drops it, and fills it in on reads
 * from `placeAt`, until the oldest supported app reads zones.
 */
const oldAppStandZone = { areaId: idSchema.optional() };

export const StandSchema = z.object({
  ...placeIdentity,
  ...standEditable,
  ...storedText.place,
  ...oldAppStandZone,
  ...timestamps,
});

export type Stand = z.infer<typeof StandSchema>;

export const StandCreateSchema = z.strictObject({
  ...standEditable,
  ...oldAppStandZone,
  active: placeFields.active.default(true),
  ...proposedPlace,
});

export type StandCreate = z.input<typeof StandCreateSchema>;

export const StandUpdateSchema = z.strictObject({ ...standEditable, ...oldAppStandZone }).partial();

export type StandUpdate = z.input<typeof StandUpdateSchema>;

// Harvests (only the ones a member shared with the club are stored) --------------------

const harvestEditable = {
  species: speciesSchema,
  sex: HarvestSexSchema,
  lat: latitudeSchema.optional(),
  lon: longitudeSchema.optional(),
  standId: idSchema.optional(),
  /** The zone's id (its stored and API name from when zones were areas). */
  areaId: idSchema.optional(),
  notes: notesSchema.optional(),
  /** Lets the hunter withdraw a share without deleting the record. */
  shared: z.boolean(),
  harvestedAt: timestampSchema,
};

export const HarvestSchema = z
  .object({
    id: idSchema,
    clubId: idSchema,
    userId: userIdSchema,
    ...harvestEditable,
    ...storedText.harvest,
    ...timestamps,
  })
  .refine(hasLatLonPair, LAT_LON_PAIR_MESSAGE);

export type Harvest = z.infer<typeof HarvestSchema>;

export const HarvestCreateSchema = z
  .strictObject({
    /**
     * The harvest's id on the hunter's phone (its UUID), which the club API keeps, so an upload
     * sent again (a lost response, a retry) returns the harvest as saved instead of saving it
     * twice (club-data harvests.ts, createOnce). The web sends none and the club API makes one.
     */
    id: idSchema.optional(),
    ...harvestEditable,
    sex: harvestEditable.sex.default('unknown'),
    shared: harvestEditable.shared.default(true),
  })
  .refine(hasLatLonPair, LAT_LON_PAIR_MESSAGE);

export type HarvestCreate = z.input<typeof HarvestCreateSchema>;

export const HarvestUpdateSchema = z
  .strictObject(harvestEditable)
  .partial()
  .refine(hasLatLonPair, LAT_LON_PAIR_MESSAGE);

export type HarvestUpdate = z.input<typeof HarvestUpdateSchema>;

/** A harvest date sent is not ahead of `now` (beyond HARVEST_CLOCK_SKEW_MS, dateBounds.ts). */
const harvestedBy = (now: Date) => (h: { harvestedAt?: string | undefined }) =>
  h.harvestedAt === undefined || isNotFuture(h.harvestedAt, now, HARVEST_CLOCK_SKEW_MS);

const HARVEST_AHEAD = { message: DATE_PROBLEMS.harvestAhead, path: ['harvestedAt'] };

/** HarvestCreateSchema as of `now` (the caller's clock): the harvest is not dated ahead. */
export const harvestCreateSchemaAt = (now: Date) =>
  HarvestCreateSchema.refine(harvestedBy(now), HARVEST_AHEAD);

/** HarvestUpdateSchema as of `now` (the caller's clock): a new date is not ahead. */
export const harvestUpdateSchemaAt = (now: Date) =>
  HarvestUpdateSchema.refine(harvestedBy(now), HARVEST_AHEAD);
