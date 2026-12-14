import { type SheetDetent } from '@huntclub/design';
import {
  drawReducer,
  snapDrawAction,
  zoneSnapTargets,
  type DrawAction,
  type Member,
} from '@huntclub/shared';
import { useLatest } from '@huntclub/shared/useLatest';
import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import type { ClubApi } from '../api/types';
import { onEditIntent, peekEditIntent, takeEditIntent } from '../map/editIntent';
import { useStandMoves } from '../map/StandMove';
import { type ClubDetails, deletedPlace, savedPlace, type useClubDetails } from './clubDetails';
import { clubEditSaves } from './clubEditSaves';
import { useUnsavedChanges } from '../components/unsavedChanges';
import { type Edit, editChanged, type EditOf, editStarts } from './clubEdit';
import { type ClubPlaces } from './clubPlaces';

type EditStarts = ReturnType<typeof editStarts>;

/**
 * Stands and zones' Add stand, Draw zone or Edit, Club settings' Edit on the map and the club
 * switcher's Edit property line: that editor opens once the places load (an admin's only;
 * anyone else's note is dropped), also when asked while this page is open.
 */
function useEditIntents(props: {
  status: string;
  me: Member | undefined;
  canDraw: boolean;
  places: ClubPlaces;
  starts: EditStarts;
}) {
  const [intents, setIntents] = useState(0);
  useEffect(() => onEditIntent(() => setIntents((n) => n + 1)), []);
  // The places and editors are read as they are when the intent is taken.
  const latest = useLatest(props);
  const { status, me } = props;
  useEffect(() => {
    if (status !== 'ready' || !me) return;
    const asked = peekEditIntent();
    // Create another club is My club's own (MyClub), never an editor.
    if (!asked || asked.kind === 'newClub') return;
    const intent = takeEditIntent();
    const { canDraw, places, starts } = latest.current;
    if (!intent || intent.kind === 'newClub' || !canDraw) return;
    const { stands, zones, properties } = places;
    if (intent.kind === 'stand') starts.startStand(stands.find((s) => s.id === intent.id) ?? null);
    else if (intent.kind === 'zone')
      starts.startZone(zones.find((a) => a.id === intent.id) ?? null);
    else
      starts.startProperty(
        properties.find((p) => p.id === intent.id) ??
          (intent.id === null ? (properties[0] ?? null) : null),
      );
  }, [status, me, intents, latest]);
}

/** What useClubEditor reads, and what it tells the view. */
interface ClubEditorProps {
  api: ClubApi;
  details: ReturnType<typeof useClubDetails>;
  places: ClubPlaces;
  me: Member | undefined;
  /** Only club admins change the places (the club API refuses anyone else too). */
  canDraw: boolean;
  setDetent: (detent: SheetDetent) => void;
  /** An editor opens: a stand's open details close. */
  onBegin: () => void;
  /** A property was deleted (its id). */
  onPropertyDeleted: (id: string) => void;
}

/** A drawing step; a zone's added or moved corner snaps onto its neighbours and property line. */
const drawDispatch =
  (edit: Edit | null, places: ClubPlaces, setEdit: Dispatch<SetStateAction<Edit | null>>) =>
  (action: DrawAction) => {
    const step =
      edit?.kind === 'zone'
        ? snapDrawAction(action, zoneSnapTargets(places.properties, places.zones, edit.zone?.id))
        : action;
    setEdit((e) =>
      e && (e.kind === 'property' || e.kind === 'zone')
        ? { ...e, draw: drawReducer(e.draw, step) }
        : e,
    );
  };

/**
 * The editor open (Edit, or null) and how it opened: a change since (editChanged) asks before
 * the admin leaves (useUnsavedChanges). `open` opens one.
 */
function useEditState() {
  const [edit, setEdit] = useState<Edit | null>(null);
  const [opened, setOpened] = useState<Edit | null>(null);
  useUnsavedChanges(edit !== null && opened !== null && editChanged(opened, edit));
  const open = (next: Edit) => {
    setEdit(next);
    setOpened(next);
  };
  return { edit, setEdit, open };
}

/**
 * What an admin is changing on the club's map (Edit), how each editor opens and closes, a
 * drawing's steps, a stand picked up and put down, and what Save and Delete send.
 */
export function useClubEditor(props: ClubEditorProps) {
  const { api, details, places, setDetent } = props;
  const { edit, setEdit, open } = useEditState();
  // A hold on a stand picks it up to move it, or opens its menu (map/StandMove.tsx).
  const moves = useStandMoves({
    api,
    stands: places.stands,
    onSaved: (saved) => details.change(savedPlace('stands', saved)),
  });
  const begin = (next: Edit) => {
    props.onBegin();
    moves.closeMenu();
    open(next);
    // Every editor opens with the sheet down, so the cross keeps the map (docs/DESIGN.md "Map
    // chrome" 7): placing comes first, with what to do and Put at the cross in the peek; a
    // stand's name and type are a Show more away, and Done raises them if one is missing.
    setDetent('peek');
  };
  const starts = editStarts(begin, places);
  /** Saved, deleted or cancelled: the editor closes (and after a change, the places load again). */
  const close = () => {
    setEdit(null);
    setDetent('peek');
  };
  /**
   * A change the club API made: the map shows it at once, then the places load again. Until they
   * do, the page never shows what it had before the change (a deleted zone coming back).
   */
  const done = (change: (details: ClubDetails) => ClubDetails) => {
    close();
    details.change(change);
  };
  useEditIntents({ status: details.status, me: props.me, canDraw: props.canDraw, places, starts });
  /** Move: the stand in hand, put down by a drag, a click, Enter, Done or Put at the cross. */
  const putDown = (move: EditOf<'move'>, to: [number, number] | null) => {
    if (moves.putDown(move.lift, to).kind === 'move') close();
  };
  const saves = clubEditSaves({
    api,
    places,
    done,
    onPropertyDeleted: props.onPropertyDeleted,
    onMenuStandDeleted: (id) => {
      moves.closeMenu();
      details.change(deletedPlace('stands', id));
    },
  });
  const dispatch = drawDispatch(edit, places, setEdit);
  return { edit, setEdit, moves, ...starts, begin, dispatch, close, putDown, saves };
}

export type ClubEditor = ReturnType<typeof useClubEditor>;
