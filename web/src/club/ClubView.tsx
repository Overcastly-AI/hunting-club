import { overdueAt } from '@huntclub/core';
import {
  chromePinned,
  DESKTOP_MEDIA,
  THEME_ATTRIBUTE,
  mapChrome,
  openMapInsets,
  sheetCovers,
  sheetLayout,
  SHORT_MEDIA,
  type SheetDetent,
} from '@huntclub/design';
import {
  clockReadout,
  acresText,
  canAddProperty,
  checkZone,
  checkProperty,
  clubWithProperties,
  DRAW_SUBJECTS,
  drawReducer,
  newStand,
  needsYou,
  nextTimeReadout,
  OVERDUE_ALERT_LABEL,
  pluralize,
  polygonBounds,
  PROPERTY_NAME_LABEL,
  propertyUpdateOf,
  suggestedPropertyName,
  zonesOfProperty,
  snapDrawAction,
  suggestedZoneName,
  zoneSnapTargets,
  saveError,
  standDraft,
  standsShown,
  startDrawing,
  liftStand,
  SUN,
  sunReadout,
  type Zone,
  type Club,
  type DrawAction,
  type Property,
  type Stand,
} from '@huntclub/shared';
import { Badge } from '@huntclub/ui/components/badge';
import { PortalTheme } from '@huntclub/ui/lib/portalTheme';
import { cn } from '@huntclub/ui/lib/utils';
import { AlarmClock, CircleAlert, Sunset } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ClubApi } from '../api/types';
import { ConditionsStrip, Spoken } from '../components/ConditionsStrip';
import { Loadable } from '../components/Loadable';
import { usePageHeadingFocus } from '../components/Page';
import { isLoading } from '../components/useAsync';
import { useElementSize } from '../components/useElementSize';
import { useMediaQuery } from '@huntclub/ui/hooks/use-media-query';
import { useShellMapSurface } from '../shell/mapSurface';
import { useClubBasemap, useMapDrawing, useSurfaceTheme } from '../map/basemap';
import { ZoneFields } from '../map/ZoneFields';
import { clubMapPlace, clubPanel, clubViewGrid, panelSection } from '../map/classes';
import { ClubMap } from '../map/ClubMap';
import { DRAW_PADDING, restPadding } from '../map/clubMapLayout';
import { type MapFrame } from '../map/mapTypes';
import { EditSlotsContext, type EditSlots } from '../map/editSlots';
import { MapPill } from '../map/MapPill';
import { MapSheet, type SheetReveal } from '../map/MapSheet';
import { boundsCentre, planBounds } from '../map/plan';
import { onEditIntent, peekEditIntent, takeEditIntent } from '../map/editIntent';
import { DrawControls, DrawLayer } from '../map/PropertyLineEditor';
import { StandFields, StandMarkerLayer } from '../map/StandEditor';
import { MAP_SLOTS } from '../map/slots';
import { StandDrawer } from '../map/StandDrawer';
import { standMenu, StandMover, useStandMoves } from '../map/StandMove';
import { useReloadShell } from '../shell/shellClub';
import { useMyMembership, useSignedInUser } from '../signedInUser';
import { needsYourName, YourNamePrompt } from '../pages/YourName';
import {
  type ClubDetails,
  clubFacts,
  deletedPlace,
  savedPlace,
  useClubDetails,
} from './clubDetails';
import { type Edit, lonLatOf } from './clubEdit';
import { ClubCreated } from './ClubCreated';
import { ClubHeader } from './ClubHeader';
import { ClubSummary } from './ClubSummary';
import { mapProblemPlace, PILL_BOTTOM } from './clubViewLayout';
import { MapKey } from './MapKey';
import { MAP_EMPTY, needsYouChip } from './myClubCopy';
import { NeedsYou } from './NeedsYou';
import { OutNow } from './OutNow';
import { Places } from './Places';
import { Today } from './Today';

/**
 * The club on its map (docs/DESIGN.md "Map chrome"): the property line, zones and stands edge
 * to edge, with only the top pill, the icon stack and the footer line over it; beside it on a
 * desktop the side panel, and on phones and tablets the same panel as a bottom sheet. Nobody's
 * position is shown: positions only travel over the mesh, so "Out now" says where to see them.
 */
export function ClubView(props: {
  api: ClubApi;
  club: Club;
  created: boolean;
  problem?: ReactNode;
}) {
  const details = useClubDetails(props.api);
  const [now] = useState(() => Date.now());
  const heading = usePageHeadingFocus();
  const wide = useMediaQuery(DESKTOP_MEDIA);
  const short = useMediaQuery(SHORT_MEDIA);
  const [detent, setDetent] = useState<SheetDetent>('peek');
  const sectionRef = useRef<HTMLElement>(null);
  const sectionSize = useElementSize(sectionRef, { width: 0, height: 0 });
  const loaded: ClubDetails = details.status === 'ready' ? details.value : {};
  const stands = loaded.stands ?? [];
  const zones = loaded.zones ?? [];
  const properties = loaded.properties?.filter((p) => p.active !== false) ?? [];
  // The club with its properties as shown (acreage and first line), so a property saved here
  // counts at once; as loaded until they load.
  const club = loaded.properties ? clubWithProperties(props.club, properties) : props.club;
  // The property picked on the map or in the list: Fit and the plan fit it alone.
  const [propertyId, setPropertyId] = useState<string | null>(null);
  // The property lines; until the list loads, the club's first line (the club view carries it),
  // so the sun times and the overdue alert are for the property from the first paint.
  const lines = loaded.properties
    ? properties.map((p) => p.boundary)
    : club.boundary
      ? [club.boundary]
      : [];
  const bounds = planBounds({ lines, zones, stands });
  const place = bounds ? boundsCentre(bounds) : null;
  const sun = sunReadout(place, now);
  const overdue = place ? overdueAt(now, place, club.overdueGraceMinutes, SUN) : undefined;
  const facts = clubFacts(club, loaded);
  // The shared club-map picture: the layer choices this browser made last, kept across reloads.
  const { layers, setLayers, packs, saved: savedBasemaps } = useClubBasemap(loaded.mapPacks);
  // The sheet and a stand's drawer rise over the map, and the desktop's side panel (Today) sits
  // beside it: all in its night style's theme, as the map's own chrome is (UI Director,
  // 2026-12-11, and on PR 370: a light panel beside a Red light map). The page's on the rest.
  const surfaces = useSurfaceTheme(layers).theme;
  // The whole shell round the map (the sidebar, the topbar, the inset, the phone's tab bar) too.
  useShellMapSurface(surfaces);
  // How the map draws, for the map key's marks.
  const drawing = useMapDrawing(layers);
  // The stand whose details are open (tapped on the map).
  const [standId, setStandId] = useState<string | null>(null);
  const stand = stands.find((s) => s.id === standId) ?? null;
  // A name that is only the email's stand-in: ask for the one they go by.
  const user = useSignedInUser();
  const me = useMyMembership(loaded.members);
  const [nameDone, setNameDone] = useState(false);
  const reloadShell = useReloadShell();
  const askName = !nameDone && needsYourName(me, user?.email);
  // Only club admins change the properties, zones and stands (the club API refuses anyone else too).
  const canDraw = me?.role === 'admin';
  const [edit, setEdit] = useState<Edit | null>(null);
  // A hold on a stand picks it up to move it, or opens its menu (map/StandMove.tsx).
  const moves = useStandMoves({
    api: props.api,
    stands,
    onSaved: (saved) => details.change(savedPlace('stands', saved)),
  });
  const todo = details.status === 'ready' ? needsYou({ club, ...details.value, now }) : null;
  const needsHeading = useRef<HTMLHeadingElement>(null);
  // Where the sheet's body scrolls to when it rises (MapSheet): Needs you, or an editor's top.
  const [reveal, setReveal] = useState<SheetReveal | null>(null);
  const revealed = (to: SheetReveal['to']) =>
    setReveal((r: SheetReveal | null) => ({ key: (r?.key ?? 0) + 1, to }));
  // Where an editor puts its pill, draw bar and fields (map/editSlots.tsx).
  const [pillSlot, setPillSlot] = useState<HTMLElement | null>(null);
  const [barSlot, setBarSlot] = useState<HTMLElement | null>(null);
  const [bodySlot, setBodySlot] = useState<HTMLElement | null>(null);
  const slots: EditSlots = {
    pill: pillSlot,
    bar: barSlot,
    body: bodySlot,
    reveal: () => raise('half'),
  };
  /**
   * Moves the sheet to `next`. An editor's fields open scrolled to their top when the sheet rises
   * from its peek (the stand's name and type first), however the panel was scrolled before.
   */
  const raise = (next: SheetDetent) => {
    if (edit && detent === 'peek' && next !== 'peek') revealed(null);
    setDetent(next);
  };
  // Where the sheet sits (sheetLayout): the plan's fit and the cross keep clear of it
  // (openMapInsets). The footer line rides a bottom sheet (the map keeps its row clear above it);
  // beside a side sheet it sits on the map's bottom, and the map keeps the sheet's column clear.
  // An editor's peek holds its draw bar, its tools named under their icons (`webEditor`).
  const surface = edit ? 'webEditor' : 'web';
  const sheet = wide ? null : sheetLayout(sectionSize, detent, surface, short);
  const footer = sheet?.footer.lift ?? 0;
  // At full a bottom sheet covers the map: only peek and half show the map's chrome.
  const covered = sheet?.covers ?? false;
  const begin = (next: Edit) => {
    setStandId(null);
    moves.closeMenu();
    setEdit(next);
    // Every editor opens with the sheet down, so the cross keeps the map (docs/DESIGN.md "Map
    // chrome" 7): placing comes first, with what to do and Put at the cross in the peek; a
    // stand's name and type are a Show more away, and Done raises them if one is missing.
    setDetent('peek');
  };
  const startProperty = (property: Property | null) =>
    begin({
      kind: 'property',
      property,
      name: property?.name ?? suggestedPropertyName(club.name, properties.length),
      acres: acresText(property?.acreage),
      draw: startDrawing(property?.boundary),
      error: null,
    });
  const startDraw = () => startProperty(null);
  const startZone = (zone: Zone | null) =>
    begin({
      kind: 'zone',
      zone,
      // A new zone is offered the next free "Zone N", which the admin may change.
      name: zone?.name ?? suggestedZoneName(zones),
      draw: startDrawing(zone?.boundary),
      error: null,
    });
  const startStand = (s: Stand | null) =>
    begin({ kind: 'stand', stand: s, draft: s ? standDraft(s) : newStand() });
  /** A drawing step; a zone's added or moved corner snaps onto its neighbours and property line. */
  const dispatch = (action: DrawAction) => {
    const step =
      edit?.kind === 'zone'
        ? snapDrawAction(action, zoneSnapTargets(properties, zones, edit.zone?.id))
        : action;
    setEdit((e) =>
      e && (e.kind === 'property' || e.kind === 'zone')
        ? { ...e, draw: drawReducer(e.draw, step) }
        : e,
    );
  };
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
  // Stands and zones' Add stand, Draw zone or Edit, Club settings' Edit on the map and the club
  // switcher's Edit property line: that editor opens once the places load (an admin's only;
  // anyone else's note is dropped), also when asked while this page is open.
  const [intents, setIntents] = useState(0);
  useEffect(() => onEditIntent(() => setIntents((n) => n + 1)), []);
  useEffect(() => {
    if (details.status !== 'ready' || !me) return;
    const asked = peekEditIntent();
    // Create another club is My club's own (MyClub), never an editor.
    if (!asked || asked.kind === 'newClub') return;
    const intent = takeEditIntent();
    if (!intent || intent.kind === 'newClub' || !canDraw) return;
    if (intent.kind === 'stand') startStand(stands.find((s) => s.id === intent.id) ?? null);
    else if (intent.kind === 'zone') startZone(zones.find((a) => a.id === intent.id) ?? null);
    else
      startProperty(
        properties.find((p) => p.id === intent.id) ??
          (intent.id === null ? (properties[0] ?? null) : null),
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- takes an edit intent when the places load or a new one arrives; the places are read as they are then
  }, [details.status, me, intents]);
  /** Move: the stand in hand, put down by a drag, a click, Enter, Done or Put at the cross. */
  const putDown = (move: Extract<Edit, { kind: 'move' }>, to: [number, number] | null) => {
    if (moves.putDown(move.lift, to).kind === 'move') close();
  };
  // What is being edited is drawn by its editor, not as part of the plan.
  const shownZones = edit?.kind === 'zone' ? zones.filter((a) => a.id !== edit.zone?.id) : zones;
  const shownProperties =
    edit?.kind === 'property' ? properties.filter((p) => p.id !== edit.property?.id) : properties;
  // A saved stand or zone is brought into the open map when its editor opens.
  const focusAt: [number, number] | null =
    edit?.kind === 'stand' && edit.stand
      ? [edit.stand.lon, edit.stand.lat]
      : edit?.kind === 'zone' && edit.zone
        ? lonLatOf(boundsCentre(polygonBounds(edit.zone.boundary)))
        : null;
  const focusKey =
    edit?.kind === 'stand'
      ? edit.stand?.id
      : edit?.kind === 'zone'
        ? edit.zone?.id
        : edit?.kind === 'property'
          ? edit.property?.id
          : undefined;
  // Each editor opens with the properties filling the open map (else everything drawn; with
  // nothing drawn yet, the map stays where the admin found the property). A saved area's or
  // property's editor fits that shape itself, so its corners spread over the open map.
  const fitBounds =
    edit?.kind === 'zone' && edit.zone
      ? polygonBounds(edit.zone.boundary)
      : edit?.kind === 'property' && edit.property
        ? polygonBounds(edit.property.boundary)
        : (planBounds({ lines: properties.map((p) => p.boundary), zones: [], stands: [] }) ??
          bounds);
  const fit =
    // Move keeps the map where the admin picked the stand up.
    edit && edit.kind !== 'move' && fitBounds
      ? { key: `${edit.kind}:${focusKey ?? 'new'}`, bounds: fitBounds }
      : null;
  const shownStands = standsShown(
    edit?.kind === 'stand' || edit?.kind === 'move'
      ? stands.filter((s) => s.id !== edit.stand?.id)
      : stands,
    moves.shown,
  );

  const editor = (frame: MapFrame): ReactNode => {
    if (!edit) return null;
    if (edit.kind === 'move') {
      return (
        <StandMover
          frame={frame}
          lift={edit.lift}
          type={edit.stand.type}
          onCarry={(to) =>
            setEdit({ ...edit, lift: { ...edit.lift, at: { lon: to[0], lat: to[1] } } })
          }
          onPutDown={(to) => putDown(edit, to)}
          onCancel={close}
        />
      );
    }
    if (edit.kind === 'stand') {
      const move = (to: [number, number]) =>
        setEdit({ ...edit, draft: { ...edit.draft, lon: to[0], lat: to[1] } });
      return (
        <>
          <StandMarkerLayer frame={frame} draft={edit.draft} onMove={move} />
          <StandFields
            draft={edit.draft}
            onChange={(draft) => setEdit({ ...edit, draft })}
            onPlaceAtCross={() => move(frame.projection.unproject(...frame.cross))}
            onSave={async (fields) => {
              const stand = edit.stand
                ? await props.api.updateStand(edit.stand.id, fields)
                : await props.api.createStand(fields);
              done(savedPlace('stands', stand));
            }}
            onDelete={
              edit.stand
                ? async () => {
                    const { id } = edit.stand!;
                    await props.api.deleteStand(id);
                    done(deletedPlace('stands', id));
                  }
                : undefined
            }
            onCancel={close}
          />
        </>
      );
    }
    if (edit.kind === 'property') {
      const property = edit;
      // The shared property rules (its name, acres, line, the club's other properties and its
      // zones), as the club API checks them: a property they refuse is never sent.
      const check = (draw = property.draw) =>
        checkProperty(
          { ...property, draw },
          properties.filter((p) => p.id !== property.property?.id),
          property.property ? zonesOfProperty(zones, properties, property.property.id) : [],
        );
      return (
        <>
          <DrawLayer
            frame={frame}
            state={edit.draw}
            dispatch={dispatch}
            subject={DRAW_SUBJECTS.property}
          />
          <DrawControls
            frame={frame}
            state={edit.draw}
            dispatch={dispatch}
            subject={DRAW_SUBJECTS.property}
            validate={(draw) => {
              const checked = check(draw);
              return typeof checked === 'string' ? checked : null;
            }}
            fields={
              <ZoneFields
                noun={DRAW_SUBJECTS.property.noun}
                nameLabel={PROPERTY_NAME_LABEL}
                name={property.name}
                onName={(name) => setEdit({ ...property, name })}
                acres={{
                  text: property.acres,
                  onChange: (acres) => setEdit({ ...property, acres }),
                }}
                onDelete={
                  property.property
                    ? async () => {
                        const { id } = property.property!;
                        await props.api.deleteProperty(id);
                        if (propertyId === id) setPropertyId(null);
                        done(deletedPlace('properties', id));
                      }
                    : undefined
                }
                onDeleteError={(e) =>
                  setEdit({ ...property, error: saveError(e, DRAW_SUBJECTS.property.noun) })
                }
                error={property.error}
              />
            }
            onSave={async (_line, draw) => {
              const checked = check(draw);
              if (typeof checked === 'string') throw new Error(checked);
              const saved = property.property
                ? await props.api.updateProperty(property.property.id, propertyUpdateOf(checked))
                : await props.api.createProperty(checked);
              done(savedPlace('properties', saved));
            }}
            onCancel={close}
          />
        </>
      );
    }
    const zone = edit;
    // The shared zone rules (its name, shape, and the zone rule among the club's properties and
    // other zones), as the club API checks them: a zone they refuse is never sent.
    const check = (draw = zone.draw) =>
      checkZone(zone.name, draw, { properties, zones, editingId: zone.zone?.id });
    return (
      <>
        <DrawLayer
          frame={frame}
          state={edit.draw}
          dispatch={dispatch}
          subject={DRAW_SUBJECTS.zone}
        />
        <DrawControls
          frame={frame}
          state={edit.draw}
          dispatch={dispatch}
          subject={DRAW_SUBJECTS.zone}
          validate={(draw) => {
            const checked = check(draw);
            return typeof checked === 'string' ? checked : null;
          }}
          fields={
            <ZoneFields
              name={zone.name}
              onName={(name) => setEdit({ ...zone, name })}
              onDelete={
                zone.zone
                  ? async () => {
                      const { id } = zone.zone!;
                      await props.api.deleteZone(id);
                      done(deletedPlace('zones', id));
                    }
                  : undefined
              }
              onDeleteError={(e) => setEdit({ ...zone, error: saveError(e, 'zone') })}
              error={zone.error}
            />
          }
          onSave={async (_line, draw) => {
            const fields = check(draw);
            if (typeof fields === 'string') throw new Error(fields);
            const savedZone = zone.zone
              ? await props.api.updateZone(zone.zone.id, fields)
              : await props.api.createZone(fields);
            done(savedPlace('zones', savedZone));
          }}
          onCancel={close}
        />
      </>
    );
  };

  // The sheet's peek leads with what the admin acts on: when the overdue alert goes out (or the
  // most urgent to-do), and a Badge with how many to-dos need them, which opens the list.
  const lead: ReactNode =
    overdue !== undefined ? (
      <Spoken
        wording={{
          short: `${OVERDUE_ALERT_LABEL} ${clockReadout(overdue).short}`,
          spoken: `${OVERDUE_ALERT_LABEL} ${clockReadout(overdue).spoken}`,
        }}
      />
    ) : (
      (todo?.[0]?.title ?? (facts || club.name))
    );
  const peek = (
    <div className="flex min-w-0 items-center gap-2">
      <p className="m-0 min-w-0 flex-1 truncate text-title tabular-nums">{lead}</p>
      {todo?.length ? (
        <Badge asChild variant="warning">
          <button
            type="button"
            className="tabular-nums"
            onClick={() => {
              // Half, scrolled so Needs you is at the top, its heading focused.
              setDetent('half');
              revealed(() => needsHeading.current);
            }}
          >
            <CircleAlert aria-hidden />
            {needsYouChip(todo.length)}
          </button>
        </Badge>
      ) : null}
    </div>
  );
  // The editor's draw bar, in the peek or at the top of the panel.
  const bar = <div ref={setBarSlot} className="min-w-0" />;
  const panel = (
    <>
      <div ref={setBodySlot} hidden={!edit} />
      {edit ? null : <ClubHeader name={club.name} admin={canDraw} />}
      {props.created || (askName && me) ? (
        <div className={cn(panelSection, 'grid gap-4')}>
          {props.created ? <ClubCreated api={props.api} /> : null}
          {askName && me ? (
            <YourNamePrompt
              api={props.api}
              me={me}
              onDone={() => {
                setNameDone(true);
                details.reload();
                reloadShell(); // the account menu shows the new name
              }}
            />
          ) : null}
        </div>
      ) : null}
      <Today
        now={now}
        conditions={place ? <ConditionsStrip sun={sun} overdueAt={overdue} /> : null}
        graceMinutes={overdue === undefined ? undefined : club.overdueGraceMinutes}
      />
      <Loadable state={details} skeleton="panel">
        {(value) => (
          <>
            <NeedsYou
              items={todo ?? []}
              onDraw={canDraw ? startDraw : undefined}
              drawing={edit?.kind === 'property' && !edit.property}
              headingRef={needsHeading}
            />
            <OutNow />
            <Places
              facts={facts}
              stands={value.stands ?? []}
              zones={value.zones ?? []}
              properties={properties}
              selectedPropertyId={propertyId}
              onSelectProperty={setPropertyId}
              noLine={canDraw && !club.boundary}
              editing={edit !== null}
              onStand={(s) => setStandId(s.id)}
              {...(canDraw
                ? {
                    admin: {
                      canAddProperty: canAddProperty(properties.length),
                      onAddProperty: startDraw,
                      onProperty: startProperty,
                      onAddStand: () => startStand(null),
                      onAddZone: () => startZone(null),
                      onZone: startZone,
                    },
                  }
                : {})}
            />
            <ClubSummary details={value} />
            <MapKey drawing={drawing} />
          </>
        )}
      </Loadable>
    </>
  );

  // A desktop at rest has no pill (the side panel's Today has the times): nothing to fit under.
  const pillBottom = edit || !wide ? PILL_BOTTOM : 0;

  return (
    <EditSlotsContext.Provider value={slots}>
      <section
        ref={sectionRef}
        data-slot={MAP_SLOTS.clubView}
        data-editing={edit ? edit.kind : undefined}
        className={clubViewGrid}
        aria-labelledby="club-title"
        // Its stands, zones and properties are still loading (or loading again behind what
        // was last loaded): the map and panel fill in.
        aria-busy={isLoading(details) || undefined}
      >
        <ClubMap
          className={clubMapPlace}
          properties={shownProperties}
          selectedPropertyId={edit ? null : propertyId}
          zones={shownZones}
          stands={shownStands}
          label={`Map of ${club.name}: ${pluralize(properties.length, 'property', 'properties')}, ${pluralize(zones.length, 'zone')} and ${pluralize(stands.length, 'stand')}.`}
          packs={packs}
          layers={layers}
          onLayersChange={setLayers}
          savedBasemaps={savedBasemaps}
          interactive
          searchAddress={props.api.searchAddress}
          editing={edit !== null}
          pinned={chromePinned({ now, overdueAt: overdue })}
          // Editors fit the property into the open map as closely as a corner's target allows,
          // its handles clear of the footer line too.
          insets={openMapInsets(sheet, {
            top: pillBottom,
            // At rest a phone on its side keeps the editors' closer padding: its map is short.
            ...(edit
              ? { pad: DRAW_PADDING, handles: true }
              : { pad: restPadding(short), sheetGap: mapChrome.inset }),
          })}
          footer={footer}
          footerShift={sheet?.footer.shift ?? 0}
          covered={covered}
          {...(sheet ? { sheetRects: sheetCovers(sheet, sectionSize) } : {})}
          fit={fit}
          focus={focusAt && focusKey ? { key: focusKey, at: focusAt, top: pillBottom } : null}
          empty={details.status === 'ready' && !canDraw ? MAP_EMPTY : null}
          findLand={details.status === 'ready' && canDraw}
          {...(edit
            ? {
                onMapClick: (at: [number, number]) =>
                  edit.kind === 'move'
                    ? putDown(edit, at)
                    : edit.kind === 'stand'
                      ? setEdit({ ...edit, draft: { ...edit.draft, lon: at[0], lat: at[1] } })
                      : dispatch({ type: 'add', at }),
                overlay: editor,
              }
            : {
                onStandSelect: (s: { id: string }) => setStandId(s.id),
                selectedStandId: stand?.id ?? null,
                onPropertySelect: setPropertyId,
                ...(canDraw
                  ? {
                      onZoneSelect: (a: { id: string }) =>
                        startZone(zones.find((x) => x.id === a.id) ?? null),
                      // Only admins pick stands up (the club API refuses anyone else too).
                      standHold: moves.hold,
                      standMenu: moves.menuStand
                        ? standMenu({
                            stand: moves.menuStand,
                            onClose: moves.closeMenu,
                            onAction: (action) => {
                              const picked = moves.menuStand!;
                              if (action === 'edit') return startStand(picked);
                              begin({
                                kind: 'move',
                                stand: picked,
                                lift: liftStand(picked, 'move'),
                              });
                            },
                            onDelete: async () => {
                              const { id } = moves.menuStand!;
                              await props.api.deleteStand(id);
                              moves.closeMenu();
                              details.change(deletedPlace('stands', id));
                            },
                          })
                        : null,
                    }
                  : {}),
              })}
        >
          {/* The sidebar (desktop) or the tab bar's page (phones) names the club; here it is the
              page's heading for screen readers, and the pill shows only the next time. */}
          <h1 id="club-title" className="sr-only" tabIndex={-1} ref={heading}>
            {club.name}
          </h1>
          {props.problem ? (
            <div className={mapProblemPlace} style={{ top: pillBottom + mapChrome.inset }}>
              {props.problem}
            </div>
          ) : null}
          {/* An editor's pill goes in its slot. At rest a desktop has no pill (docs/DESIGN.md
              "Map chrome" 2): the side panel's Today section shows the same times. */}
          {edit ? (
            <div ref={setPillSlot} className="contents" />
          ) : wide || !place ? null : (
            // With nowhere on the map yet there are no sun times: no pill of dashes.
            <MapPill
              next={nextTimeReadout(sun, overdue, now)}
              icon={
                sun.untilSunset || overdue === undefined || overdue <= now ? Sunset : AlarmClock
              }
              card={<ConditionsStrip sun={sun} overdueAt={overdue} compact />}
            />
          )}
        </ClubMap>
        {wide ? (
          <PortalTheme.Provider value={surfaces}>
            <aside
              data-slot={MAP_SLOTS.clubPanel}
              aria-label="Club panel"
              className={clubPanel}
              {...{ [THEME_ATTRIBUTE]: surfaces }}
            >
              {edit ? <div className="border-b border-border px-4 py-1">{bar}</div> : null}
              {panel}
            </aside>
          </PortalTheme.Provider>
        ) : (
          <MapSheet
            label="Club panel"
            detent={detent}
            onDetent={raise}
            mapWidth={sectionSize.width}
            mapHeight={sectionSize.height}
            summary={edit ? bar : peek}
            surface={surface}
            // At full only the grabber heads it: the tab bar's page already names the club.
            fullSummary={edit !== null}
            reveal={reveal}
            theme={surfaces}
          >
            {panel}
          </MapSheet>
        )}
        <PortalTheme.Provider value={surfaces}>
          <StandDrawer
            stand={stand}
            onClose={() => setStandId(null)}
            zones={loaded.zones}
            harvests={loaded.harvests}
            members={loaded.members}
            onEdit={canDraw ? startStand : undefined}
          />
        </PortalTheme.Provider>
      </section>
    </EditSlotsContext.Provider>
  );
}
