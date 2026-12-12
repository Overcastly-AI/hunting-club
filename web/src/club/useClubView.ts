import { sheetLayout, type SheetDetent } from '@huntclub/design';
import { needsYou, type Club } from '@huntclub/shared';
import { useRef, useState, type ReactNode } from 'react';
import type { ClubApi } from '../api/types';
import { usePageHeadingFocus } from '../components/Page';
import { type EditSlots } from '../map/editSlots';
import { type ClubDetails, useClubDetails } from './clubDetails';
import { type Edit } from './clubEdit';
import { clubPlaces } from './clubPlaces';
import { PILL_BOTTOM } from './clubViewLayout';
import { editFrame } from './editView';
import { useClubEditor } from './useClubEditor';
import { useClubMapLook } from './useClubMapLook';
import { type ClubSheet, useClubSheet } from './useClubSheet';
import { useNameAsk } from './useNameAsk';

export interface ClubViewProps {
  api: ClubApi;
  club: Club;
  created: boolean;
  problem?: ReactNode;
}

/**
 * Where the sheet sits (sheetLayout): the plan's fit and the cross keep clear of it
 * (openMapInsets). The footer line rides a bottom sheet (the map keeps its row clear above it);
 * beside a side sheet it sits on the map's bottom, and the map keeps the sheet's column clear.
 * An editor's peek holds its draw bar, its tools named under their icons (`webEditor`).
 */
function sheetChrome(sheet: ClubSheet, edit: Edit | null) {
  const surface = edit ? ('webEditor' as const) : ('web' as const);
  const layout = sheet.wide
    ? null
    : sheetLayout(sheet.sectionSize, sheet.detent, surface, sheet.short);
  return {
    surface,
    sheet: layout,
    footer: layout?.footer.lift ?? 0,
    // At full a bottom sheet covers the map: only peek and half show the map's chrome.
    covered: layout?.covers ?? false,
    // A desktop at rest has no pill (the side panel's Today has the times): nothing to fit under.
    pillBottom: edit || !sheet.wide ? PILL_BOTTOM : 0,
  };
}

/**
 * Moves the sheet to `next`. An editor's fields open scrolled to their top when the sheet rises
 * from its peek (the stand's name and type first), however the panel was scrolled before.
 */
function sheetRaise(sheet: ClubSheet, edit: Edit | null) {
  const raise = (next: SheetDetent) => {
    if (edit && sheet.detent === 'peek' && next !== 'peek') sheet.revealed(null);
    sheet.setDetent(next);
  };
  const slots: EditSlots = { ...sheet.slots, reveal: () => raise('half') };
  return { raise, slots };
}

/** The club's details as loaded (and as they change), and its places as shown. */
function useClubData(api: ClubApi, clubAsLoaded: Club) {
  const details = useClubDetails(api);
  const [now] = useState(() => Date.now());
  const loaded: ClubDetails = details.status === 'ready' ? details.value : {};
  const places = clubPlaces(clubAsLoaded, loaded, now);
  const todo =
    details.status === 'ready' ? needsYou({ club: places.club, ...details.value, now }) : null;
  return { details, now, loaded, places, todo };
}

/** Everything My club's view reads and does: the club's places, the sheet, and its editors. */
export function useClubView(props: ClubViewProps) {
  const data = useClubData(props.api, props.club);
  const { details, loaded, places } = data;
  const heading = usePageHeadingFocus();
  const sheet = useClubSheet();
  // The property picked on the map or in the list: Fit and the plan fit it alone.
  const [propertyId, setPropertyId] = useState<string | null>(null);
  const look = useClubMapLook(loaded.mapPacks);
  // The stand whose details are open (tapped on the map).
  const [standId, setStandId] = useState<string | null>(null);
  const you = useNameAsk(loaded.members);
  // Only club admins change the properties, zones and stands (the club API refuses anyone else too).
  const canDraw = you.me?.role === 'admin';
  const editor = useClubEditor({
    api: props.api,
    details,
    places,
    me: you.me,
    canDraw,
    setDetent: sheet.setDetent,
    onBegin: () => setStandId(null),
    onPropertyDeleted: (id) => {
      if (propertyId === id) setPropertyId(null);
    },
  });
  const { edit } = editor;
  const needsHeading = useRef<HTMLHeadingElement>(null);
  return {
    // The club as shown is places.club (with its properties), never the club as loaded.
    api: props.api,
    created: props.created,
    problem: props.problem,
    ...data,
    ...sheetRaise(sheet, edit),
    heading,
    sheet,
    propertyId,
    setPropertyId,
    look,
    setStandId,
    you,
    canDraw,
    editor,
    needsHeading,
    stand: places.stands.find((s) => s.id === standId) ?? null,
    chrome: sheetChrome(sheet, edit),
    ...editFrame(edit, places, editor.moves.shown),
  };
}

export type ClubViewState = ReturnType<typeof useClubView>;
