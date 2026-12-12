import { chromePinned, mapChrome, openMapInsets, sheetCovers } from '@huntclub/design';
import { liftStand, pluralize } from '@huntclub/shared';
import { clubMapPlace } from '../map/classes';
import { DRAW_PADDING, restPadding } from '../map/clubMapLayout';
import { type MapFrame } from '../map/mapTypes';
import { standMenu } from '../map/StandMove';
import { ClubEditorOverlay } from './ClubEditorOverlay';
import { type Edit, standAt } from './clubEdit';
import { MAP_EMPTY } from './myClubCopy';
import { type ClubViewState } from './useClubView';

/** Where the map fits the plan and what it keeps clear: the pill, the sheet and the footer. */
function mapFrameProps(view: ClubViewState) {
  const { chrome } = view;
  const { edit } = view.editor;
  const focus = view.focus;
  return {
    editing: edit !== null,
    pinned: chromePinned({ now: view.now, overdueAt: view.places.overdue }),
    // Editors fit the property into the open map as closely as a corner's target allows,
    // its handles clear of the footer line too.
    insets: openMapInsets(chrome.sheet, {
      top: chrome.pillBottom,
      // At rest a phone on its side keeps the editors' closer padding: its map is short.
      ...(edit
        ? { pad: DRAW_PADDING, handles: true }
        : { pad: restPadding(view.sheet.short), sheetGap: mapChrome.inset }),
    }),
    footer: chrome.footer,
    footerShift: chrome.sheet?.footer.shift ?? 0,
    covered: chrome.covered,
    ...(chrome.sheet ? { sheetRects: sheetCovers(chrome.sheet, view.sheet.sectionSize) } : {}),
    fit: view.fit,
    focus: focus.at && focus.key ? { key: focus.key, at: focus.at, top: chrome.pillBottom } : null,
  };
}

/** While editing: a tap on the map puts the stand down, places it, or adds a corner. */
function mapEditProps(view: ClubViewState, edit: Edit) {
  const { editor } = view;
  return {
    onMapClick: (at: [number, number]) =>
      edit.kind === 'move'
        ? editor.putDown(edit, at)
        : edit.kind === 'stand'
          ? editor.setEdit(standAt(edit, at))
          : editor.dispatch({ type: 'add', at }),
    overlay: (frame: MapFrame) => (
      <ClubEditorOverlay frame={frame} editor={editor} places={view.places} />
    ),
  };
}

/** An admin at rest: a zone opens in its editor, and a held stand is picked up or its menu opens. */
function mapAdminProps(view: ClubViewState) {
  const { editor } = view;
  const { moves } = editor;
  return {
    onZoneSelect: (a: { id: string }) =>
      editor.startZone(view.places.zones.find((x) => x.id === a.id) ?? null),
    // Only admins pick stands up (the club API refuses anyone else too).
    standHold: moves.hold,
    standMenu: moves.menuStand
      ? standMenu({
          stand: moves.menuStand,
          onClose: moves.closeMenu,
          onAction: (action) => {
            const picked = moves.menuStand!;
            if (action === 'edit') return editor.startStand(picked);
            editor.begin({ kind: 'move', stand: picked, lift: liftStand(picked, 'move') });
          },
          onDelete: () => editor.saves.menuStand(moves.menuStand!.id),
        })
      : null,
  };
}

/** At rest: a stand opens its details, a property is picked; an admin's also edit. */
function mapRestProps(view: ClubViewState) {
  return {
    onStandSelect: (s: { id: string }) => view.setStandId(s.id),
    selectedStandId: view.stand?.id ?? null,
    onPropertySelect: view.setPropertyId,
    ...(view.canDraw ? mapAdminProps(view) : {}),
  };
}

/** The club's map: its places as shown, its layers, and what a tap or an editor does on it. */
export function clubViewMapProps(view: ClubViewState) {
  const { places, shown, look, details, canDraw } = view;
  const { edit } = view.editor;
  const { club, properties, zones, stands } = places;
  return {
    className: clubMapPlace,
    properties: shown.properties,
    selectedPropertyId: edit ? null : view.propertyId,
    zones: shown.zones,
    stands: shown.stands,
    label: `Map of ${club.name}: ${pluralize(properties.length, 'property', 'properties')}, ${pluralize(zones.length, 'zone')} and ${pluralize(stands.length, 'stand')}.`,
    packs: look.packs,
    layers: look.layers,
    onLayersChange: look.setLayers,
    savedBasemaps: look.savedBasemaps,
    interactive: true,
    searchAddress: view.api.searchAddress,
    ...mapFrameProps(view),
    empty: details.status === 'ready' && !canDraw ? MAP_EMPTY : null,
    findLand: details.status === 'ready' && canDraw,
    ...(edit ? mapEditProps(view, edit) : mapRestProps(view)),
  };
}
