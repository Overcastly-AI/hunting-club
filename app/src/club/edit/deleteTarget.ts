// What the club map editor's Delete step removes, and what each kind of edit is called.
import { DRAW_SUBJECTS, STAND_NOUN } from '@huntclub/shared';

import type { Edit } from './editorState';

/** What each kind of edit is called in its Delete step and its save's words. */
export const EDIT_NOUNS: Record<Edit['kind'], string> = {
  stand: STAND_NOUN,
  zone: DRAW_SUBJECTS.zone.noun,
  property: DRAW_SUBJECTS.property.noun,
};

/** A saved stand, zone or property being edited: what its Delete step removes. */
export type DeleteTarget = { kind: Edit['kind']; id: string; noun: string; name: string };

const target = (kind: Edit['kind'], id: string, name: string): DeleteTarget => ({
  kind,
  id,
  noun: EDIT_NOUNS[kind],
  name,
});

export function deleteTarget(edit: Edit | null): DeleteTarget | null {
  if (edit?.kind === 'stand' && edit.draft.id)
    return target('stand', edit.draft.id, edit.draft.name);
  if (edit?.kind === 'zone' && edit.zoneId) return target('zone', edit.zoneId, edit.name);
  if (edit?.kind === 'property' && edit.propertyId)
    return target('property', edit.propertyId, edit.name);
  return null;
}
