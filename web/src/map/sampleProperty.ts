// The sample property in the shape ClubMap draws. The property itself is shared with the app
// (@huntclub/shared/sample).
import { SAMPLE_PROPERTY } from '@huntclub/shared/sample';

/** The sample in the shape ClubMap draws (ids are the names: nothing is stored). */
export const SAMPLE_PLAN = {
  properties: [
    { id: SAMPLE_PROPERTY.name, name: SAMPLE_PROPERTY.name, boundary: SAMPLE_PROPERTY.boundary },
  ],
  zones: Object.values(SAMPLE_PROPERTY.zones).map((a) => ({ id: a.name, ...a })),
  stands: SAMPLE_PROPERTY.stands.map((s) => ({ id: s.name, ...s })),
};

/** The sample's property lines, as the plan's maths and the club layers take them. */
export const SAMPLE_LINES = SAMPLE_PLAN.properties.map((p) => p.boundary);

/** The sample as the plan's maths takes it (planBounds, withClubLayers). */
export const SAMPLE_GEOMETRY = {
  lines: SAMPLE_LINES,
  zones: SAMPLE_PLAN.zones,
  stands: SAMPLE_PLAN.stands,
};
