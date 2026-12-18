// A zone as a club admin draws and names it, on the web admin and in the app: its name's rule
// and words, and what the shared zone schema makes of a name and a drawn shape. The shape's
// tools and words are draw.ts (DRAW_SUBJECTS.zone). Pure, so both editors share it and it is
// tested in Node.
import { ZoneCreateSchema, type ZoneCreate } from './club';
import {
  DRAW_SUBJECTS,
  drawnPolygon,
  drawProblem,
  drawStillNeeded,
  type DrawState,
} from '../map/draw';
import { textProblem } from '../fields';
import { PLACE_NAME_MAX } from '../limits';
import {
  type ZoneGroundProperty,
  type ZoneGroundZone,
  zoneOnGround,
  zoneProblemWords,
} from './zones';

/** The zone's name field. */
export const ZONE_NAME_LABEL = 'Zone name';

/** What the editors say when the zone has no usable name. */
export const ZONE_NAME_PROBLEM = `Enter the zone name, up to ${PLACE_NAME_MAX} characters.`;

/** The zone's name as the shared schema reads it: null when it is good, else what to fix. */
export function checkZoneName(name: string): string | null {
  const result = ZoneCreateSchema.shape.name.safeParse(name);
  return result.success ? null : textProblem(result.error.issues, ZONE_NAME_PROBLEM);
}

/**
 * What the shared zone rules make of a name and a drawn shape among the club's ground (its
 * properties, and its zones other than `editingId`, the one being edited): the zone to save (its
 * name trimmed, its shape a closed polygon, the property it is drawn in), or what to fix, the
 * name first, then the shape, then the zone rule (zoneProblem).
 */
export function checkZone(
  name: string,
  draw: DrawState,
  ground: {
    properties: readonly ZoneGroundProperty[];
    zones: readonly ZoneGroundZone[];
    editingId?: string | undefined;
  },
): Pick<ZoneCreate, 'name' | 'boundary' | 'propertyId'> | string {
  const nameProblem = checkZoneName(name);
  if (nameProblem) return nameProblem;
  const subject = DRAW_SUBJECTS.zone;
  const problem = drawProblem(draw, subject.rule);
  if (problem) return drawStillNeeded(subject, problem);
  const boundary = drawnPolygon(draw);
  const { property, found } = zoneOnGround(
    { boundary, ...(ground.editingId ? { id: ground.editingId } : {}) },
    ground.properties,
    ground.zones,
  );
  if (found || !property) return zoneProblemWords(found ?? { problem: 'noProperty' });
  return { name: ZoneCreateSchema.shape.name.parse(name), boundary, propertyId: property.id };
}
