import { propertyUpdateOf, type DrawState, type StandCreate, type Stand } from '@huntclub/shared';
import type { ClubApi } from '../api/types';
import { type ClubDetails, deletedPlace, savedPlace } from './clubDetails';
import { checkPropertyEdit, checkZoneEdit, type EditOf, type EditPlaces } from './clubEdit';

/** What the saves send with, and whom they tell. */
interface ClubEditSavesProps {
  api: ClubApi;
  places: EditPlaces;
  done: (change: (details: ClubDetails) => ClubDetails) => void;
  /** A property was deleted (its id). */
  onPropertyDeleted: (id: string) => void;
  /** A stand's menu's Delete deleted it (no editor was open). */
  onMenuStandDeleted: (id: string) => void;
}

/**
 * What each editor's Save and Delete send to the club API. A change it made goes to `done`, so
 * the map shows it at once (and the editor closes); a property or zone the shared rules refuse
 * is never sent.
 */
export function clubEditSaves(props: ClubEditSavesProps) {
  const { api, places, done } = props;
  return {
    stand: async (stand: Stand | null, fields: StandCreate) => {
      const saved = stand ? await api.updateStand(stand.id, fields) : await api.createStand(fields);
      done(savedPlace('stands', saved));
    },
    deleteStand: async (id: string) => {
      await api.deleteStand(id);
      done(deletedPlace('stands', id));
    },
    property: async (edit: EditOf<'property'>, draw: DrawState) => {
      const checked = checkPropertyEdit(edit, draw, places);
      if (typeof checked === 'string') throw new Error(checked);
      const saved = edit.property
        ? await api.updateProperty(edit.property.id, propertyUpdateOf(checked))
        : await api.createProperty(checked);
      done(savedPlace('properties', saved));
    },
    deleteProperty: async (id: string) => {
      await api.deleteProperty(id);
      props.onPropertyDeleted(id);
      done(deletedPlace('properties', id));
    },
    zone: async (edit: EditOf<'zone'>, draw: DrawState) => {
      const fields = checkZoneEdit(edit, draw, places);
      if (typeof fields === 'string') throw new Error(fields);
      const saved = edit.zone
        ? await api.updateZone(edit.zone.id, fields)
        : await api.createZone(fields);
      done(savedPlace('zones', saved));
    },
    /** A stand's menu's Delete. */
    menuStand: async (id: string) => {
      await api.deleteStand(id);
      props.onMenuStandDeleted(id);
    },
    deleteZone: async (id: string) => {
      await api.deleteZone(id);
      done(deletedPlace('zones', id));
    },
  };
}
