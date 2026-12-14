import {
  acresText,
  checkProperty,
  checkZone,
  newStand,
  standDraft,
  startDrawing,
  suggestedPropertyName,
  suggestedZoneName,
  zonesOfProperty,
  type DrawState,
  type Property,
  type Stand,
  type StandDraft,
  type StandLift,
  type Zone,
} from '@huntclub/shared';

export const lonLatOf = (p: { lon: number; lat: number }): [number, number] => [p.lon, p.lat];

/**
 * What an admin is changing on the map: a property (new or saved: its name, deeded acres and
 * line), a zone (new or saved), a stand, or a stand picked up with its menu's Move.
 */
export type Edit =
  | {
      kind: 'property';
      property: Property | null;
      name: string;
      acres: string;
      draw: DrawState;
      error: string | null;
    }
  | { kind: 'zone'; zone: Zone | null; name: string; draw: DrawState; error: string | null }
  | { kind: 'stand'; stand: Stand | null; draft: StandDraft }
  | { kind: 'move'; stand: Stand; lift: StandLift };

/**
 * What an edit would save, to tell whether it changed: never its error, nor a drawing's undo
 * history or selected corner. A stand picked up (move) is saved the moment it is put down.
 */
function savedPart(edit: Edit): unknown {
  switch (edit.kind) {
    case 'property':
      return [edit.name, edit.acres, edit.draw.corners, edit.draw.closed];
    case 'zone':
      return [edit.name, edit.draw.corners, edit.draw.closed];
    case 'stand':
      return edit.draft;
    case 'move':
      return null;
  }
}

/** Whether an editor holds a change not saved yet: what it would save differs from its start. */
export const editChanged = (from: Edit, to: Edit): boolean =>
  JSON.stringify(savedPart(from)) !== JSON.stringify(savedPart(to));

/** One kind of edit. */
export type EditOf<K extends Edit['kind']> = Extract<Edit, { kind: K }>;

/** The club's places an editor checks against (as shown: active properties only). */
export interface EditPlaces {
  properties: readonly Property[];
  zones: readonly Zone[];
}

/** How each editor opens: on a saved property, zone or stand, or on a new one (null). */
export function editStarts(
  begin: (next: Edit) => void,
  places: EditPlaces & { club: { name: string } },
) {
  const startProperty = (property: Property | null) =>
    begin({
      kind: 'property',
      property,
      name: property?.name ?? suggestedPropertyName(places.club.name, places.properties.length),
      acres: acresText(property?.acreage),
      draw: startDrawing(property?.boundary),
      error: null,
    });
  const startZone = (zone: Zone | null) =>
    begin({
      kind: 'zone',
      zone,
      // A new zone is offered the next free "Zone N", which the admin may change.
      name: zone?.name ?? suggestedZoneName(places.zones),
      draw: startDrawing(zone?.boundary),
      error: null,
    });
  const startStand = (s: Stand | null) =>
    begin({ kind: 'stand', stand: s, draft: s ? standDraft(s) : newStand() });
  return { startProperty, startDraw: () => startProperty(null), startZone, startStand };
}

/**
 * The shared property rules (its name, acres, line, the club's other properties and its zones),
 * as the club API checks them: a property they refuse is never sent.
 */
export const checkPropertyEdit = (edit: EditOf<'property'>, draw: DrawState, places: EditPlaces) =>
  checkProperty(
    { ...edit, draw },
    places.properties.filter((p) => p.id !== edit.property?.id),
    edit.property ? zonesOfProperty(places.zones, places.properties, edit.property.id) : [],
  );

/**
 * The shared zone rules (its name, shape, and the zone rule among the club's properties and
 * other zones), as the club API checks them: a zone they refuse is never sent.
 */
export const checkZoneEdit = (edit: EditOf<'zone'>, draw: DrawState, places: EditPlaces) =>
  checkZone(edit.name, draw, {
    properties: places.properties,
    zones: places.zones,
    editingId: edit.zone?.id,
  });

/** A check's refusal in words, or null when it passes (the draw bar's Done). */
export const refusalOf = (checked: unknown): string | null =>
  typeof checked === 'string' ? checked : null;

/** A stand's editor with its stand placed at `to` (a tap on the map, a drag, Put at the cross). */
export const standAt = (edit: EditOf<'stand'>, to: [number, number]): Edit => ({
  ...edit,
  draft: { ...edit.draft, lon: to[0], lat: to[1] },
});
