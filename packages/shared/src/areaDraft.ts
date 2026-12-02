// An area as a club admin draws and names it, on the web admin and in the app: its name's rule
// and words, and what the shared area schema makes of a name and a drawn shape. The shape's
// tools and words are draw.ts (DRAW_SUBJECTS.area). Pure, so both editors share it and it is
// tested in Node.
import { AreaCreateSchema, type AreaCreate } from './club';
import { DRAW_SUBJECTS, drawnPolygon, drawProblem, drawStillNeeded, type DrawState } from './draw';
import { PLACE_NAME_MAX } from './limits';

/** The area's name field. */
export const AREA_NAME_LABEL = 'Area name';

/** What the editors say when the area has no usable name. */
export const AREA_NAME_PROBLEM = `Enter the area name, up to ${PLACE_NAME_MAX} characters.`;

/** The area's name as the shared schema reads it: null when it is good, else what to fix. */
export function checkAreaName(name: string): string | null {
  return AreaCreateSchema.shape.name.safeParse(name).success ? null : AREA_NAME_PROBLEM;
}

/**
 * What the shared area rules make of a name and a drawn shape: the area to save (its name
 * trimmed, its shape a closed polygon), or what to fix, the name first.
 */
export function checkArea(
  name: string,
  draw: DrawState,
): Pick<AreaCreate, 'name' | 'boundary'> | string {
  const nameProblem = checkAreaName(name);
  if (nameProblem) return nameProblem;
  const subject = DRAW_SUBJECTS.area;
  const problem = drawProblem(draw, subject.rule);
  if (problem) return drawStillNeeded(subject, problem);
  return { name: AreaCreateSchema.shape.name.parse(name), boundary: drawnPolygon(draw) };
}
