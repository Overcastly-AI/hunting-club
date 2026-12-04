// Stand and area mesh ids (docs/SPEC.md "Mesh protocol"): the small number the radio sends instead
// of a place's UUID, unique within the club and kind, never reused and never changed. One rule
// for every surface, split into two ranges that never overlap:
//
// - Counted: a place made with signal (the web admin, the app online) gets the club API's next
//   number, from 1 (club-data places.ts, a counter per club and kind).
// - Derived: a place made on a phone offline proposes derivedMeshId(its UUID), so a check-in over
//   the mesh can name it before it syncs. It can only collide with another phone's derived id;
//   the club API keeps the first claim and counts a new id out for the second.
//
// Both ranges are uint32, the CheckIn wire field (packages/mesh appPort.ts `standId`/`areaId`, a
// varint), so the wire format is unchanged.
import { z } from 'zod';

import { UINT32_MAX } from './fields';

/** The first id of the derived range: the top half of uint32. */
const DERIVED_MIN = 0x8000_0000;

/** Ids the club API counts out, from 1. */
export const COUNTED_MESH_IDS = { min: 1, max: DERIVED_MIN - 1 } as const;
/** Ids a phone derives for a place it made offline (derivedMeshId). */
export const DERIVED_MESH_IDS = { min: DERIVED_MIN, max: UINT32_MAX } as const;

/** A mesh id a client proposes for a new place: derived, never a counted one. */
export const derivedMeshIdSchema = z.number().int().min(DERIVED_MESH_IDS.min).max(UINT32_MAX);

/** The id is in the derived range (a place first made on a phone offline). */
export const isDerivedMeshId = (meshId: number) =>
  Number.isInteger(meshId) && meshId >= DERIVED_MESH_IDS.min && meshId <= DERIVED_MESH_IDS.max;

/**
 * The derived mesh id of a place's UUID: 32-bit FNV-1a over its lowercase text, its low 31 bits
 * placed in the derived range. The same UUID always gives the same id, on every phone.
 */
export function derivedMeshId(id: string): number {
  let hash = 0x811c_9dc5;
  for (const char of id.toLowerCase()) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 0x0100_0193);
  }
  return DERIVED_MIN + ((hash >>> 0) & 0x7fff_ffff);
}
