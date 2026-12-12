import { overdueAt } from '@huntclub/core';
import {
  chromePinned,
  DESKTOP_MEDIA,
  MAP_STYLE_ATTRIBUTE,
  THEME_ATTRIBUTE,
  mapChrome,
  openMapInsets,
  sheetCovers,
  sheetLayout,
  SHORT_MEDIA,
  type SheetDetent,
} from '@huntclub/design';
import {
  formatAcres,
  ADMIN_PAGES,
  CLUB_NAME_MAX,
  clockReadout,
  ClubCreateRequestSchema,
  DISPLAY_NAME_MAX,
  DISPLAY_NAME_PROBLEMS,
  DISPLAY_NAME_PURPOSE,
  INITIALS_HINT,
  INITIALS_MAX,
  acresText,
  canAddProperty,
  checkZone,
  checkProperty,
  clubWithProperties,
  DRAW_SUBJECTS,
  EDIT_MENU,
  drawReducer,
  INITIALS_PROBLEM,
  newStand,
  needsYou,
  nextTimeReadout,
  OVERDUE_ALERT_LABEL,
  pluralize,
  polygonBounds,
  PROPERTY_NAME_LABEL,
  PROPERTY_PICK,
  PROPERTY_PROBLEMS,
  propertyLabel,
  propertyUpdateOf,
  suggestedPropertyName,
  zonesOfProperty,
  snapDrawAction,
  suggestedZoneName,
  zoneSnapTargets,
  zoneFindings,
  saveError,
  standDraft,
  standsShown,
  startDrawing,
  liftStand,
  SUN,
  sunReadout,
  ClubApiRequestError,
  CLUBS_PER_USER_MAX,
  CLUB_DETAILS_PROBLEMS,
  CLUB_SETTINGS,
  textProblem,
  type Zone,
  type ZoneFinding,
  type Club,
  type DrawAction,
  type DrawState,
  type Harvest,
  type Invite,
  type MapPack,
  type Member,
  type NeedsYouAction,
  type NeedsYouItem,
  type NeedsYouKind,
  type Property,
  type Stand,
  type StandDraft,
  type StandLift,
  type Subscription,
  NO_CONNECTION,
} from '@huntclub/shared';
import { DOWNLOAD_PATH } from '@huntclub/shared/app';
import { Alert, AlertDescription, AlertTitle } from '@huntclub/ui/components/alert';
import { Badge } from '@huntclub/ui/components/badge';
import { Button } from '@huntclub/ui/components/button';
import { Input } from '@huntclub/ui/components/input';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@huntclub/ui/components/dropdown-menu';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@huntclub/ui/components/empty';
import { Popover, PopoverContent, PopoverTrigger } from '@huntclub/ui/components/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@huntclub/ui/components/tooltip';
import { PortalTheme } from '@huntclub/ui/lib/portalTheme';
import { focusRing } from '@huntclub/ui/lib/styles';
import { cn } from '@huntclub/ui/lib/utils';
import {
  AlarmClock,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Clock,
  CreditCard,
  Info,
  Package,
  PenLine,
  Pentagon,
  Plus,
  Settings,
  SquareDashed,
  Sunset,
  TriangleAlert,
  UserPlus,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type ReactNode, type Ref } from 'react';
import type { ClubApi } from '../api/types';
import { ConditionsStrip, Spoken } from '../components/ConditionsStrip';
import { Loadable, StaleNotice } from '../components/Loadable';
import { Page, usePageHeadingFocus } from '../components/Page';
import { isLoading, isOffline, useAsync } from '../components/useAsync';
import { useElementSize } from '../components/useElementSize';
import { useMediaQuery } from '@huntclub/ui/hooks/use-media-query';
import { StandStatus } from '../components/StandStatus';
import { standIcon } from '../components/standIcons';
import { BusyButton } from '../components/BusyButton';
import { formActions, formColumn, formError, formNote } from '../components/formText';
import { LabelledField, useFirstInvalidFocus } from '../components/LabelledField';
import { ZoneFixNote } from '../components/ZoneFixNote';
import { PAGE_COLUMN } from '../shell/layout';
import { useShellMapSurface } from '../shell/mapSurface';
import { formatWeekday } from '../format';
import { subscriptionLabel } from '../billingStatus';
import { useClubBasemap, useMapDrawing, useSurfaceTheme } from '../map/basemap';
import { startPlanStep } from './Billing';
import { ZoneFields } from '../map/ZoneFields';
import { clubMapPlace, clubPanel, clubViewGrid, panelSection, sectionHead } from '../map/classes';
import {
  ZoneShape,
  ClubMap,
  DRAW_PADDING,
  PropertyLine,
  restPadding,
  StandMarker,
  type MapFrame,
} from '../map/ClubMap';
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
import { listRow } from '../shell/listRow';
import { pageHref, PAGES, type PagePath } from '../shell/routes';
import { useReloadShell } from '../shell/shellClub';
import { useMyMembership, useSignedInUser } from '../signedInUser';
import { needsYourName, YourNamePrompt } from './YourName';

/** Your club, or a form to start one. Payment is on the Billing page. */
export function MyClub(props: { api: ClubApi }) {
  // A failed reload keeps the club last loaded on the map, saying why (a 500 never wipes it).
  const state = useAsync(() => props.api.getClub(), [props.api], {
    cache: 'club',
    keepLastOn: () => true,
    what: 'your club',
  });
  const [created, setCreated] = useState(false);
  const [another, setAnother] = useAnotherClub();
  const reloadShell = useReloadShell();

  // Nothing loaded yet and the load failed: the map, its basemap and search still work, with
  // what went wrong over it and Try again (UI Director, 2026-12-11).
  if (state.status === 'error')
    return <ClubMapOnly api={props.api} problem={state.message} onRetry={state.reload} />;
  const problem = state.status === 'ready' && state.stale ? state : null;
  return (
    <Loadable state={state} padded skeleton="club" staleNotice={false}>
      {(club) =>
        club && !another ? (
          <ClubView
            api={props.api}
            club={club}
            created={created}
            problem={problem && <MapProblem state={problem} />}
          />
        ) : (
          <div className={PAGE_COLUMN}>
            <Page
              title={club ? CLUB_SETTINGS.createAnother : MY_CLUB_TITLE}
              description="Start a club to share stands, zones and the club radio with your members."
            >
              <CreateClub
                api={props.api}
                onCreated={() => {
                  setAnother(false);
                  setCreated(true);
                  state.reload();
                  reloadShell(); // the shell names the new club
                }}
                {...(club ? { onCancel: () => setAnother(false) } : {})}
              />
            </Page>
          </div>
        )
      }
    </Loadable>
  );
}

/** The club switcher's Create another club: the create form over the club already run here. */
function useAnotherClub() {
  const [another, setAnother] = useState(false);
  useEffect(() => {
    const take = () => {
      if (peekEditIntent()?.kind !== 'newClub') return;
      takeEditIntent();
      setAnother(true);
    };
    take();
    return onEditIntent(take);
  }, []);
  return [another, setAnother] as const;
}

/** The page's name (its nav item and heading before there is a club). */
const MY_CLUB_TITLE = ADMIN_PAGES.club;

/** Where a load problem sits over the map: across its top, under the pill, clear of the edges. */
const mapProblemPlace = 'pointer-events-auto absolute inset-x-3 z-10 mx-auto max-w-xl';

/**
 * What went wrong loading the club, over the map (never instead of it), with Try again: the
 * last good club stays on the map under it.
 */
function MapProblem(props: { state: { problem?: string; reload: () => void } }) {
  return <StaleNotice state={props.state} className="shadow-md" />;
}

/**
 * My club when the club could not be loaded at all: the map with its basemap, layers and search
 * (they need no club data), and why over it with Try again.
 */
function ClubMapOnly(props: { api: ClubApi; problem: string; onRetry: () => void }) {
  const { layers, setLayers, packs, saved } = useClubBasemap(undefined);
  const heading = usePageHeadingFocus();
  return (
    <section className={cn(clubViewGrid, 'lg:grid-cols-1')} aria-labelledby="club-title">
      <ClubMap
        className={clubMapPlace}
        zones={[]}
        stands={[]}
        label="Map."
        packs={packs}
        layers={layers}
        onLayersChange={setLayers}
        savedBasemaps={saved}
        interactive
        searchAddress={props.api.searchAddress}
      >
        <h1 id="club-title" className="sr-only" tabIndex={-1} ref={heading}>
          {MY_CLUB_TITLE}
        </h1>
        <div className={mapProblemPlace} style={{ top: mapChrome.inset }}>
          <Alert variant="destructive" role="alert" className="shadow-md">
            <CircleAlert aria-hidden />
            <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
              <span>{props.problem}</span>
              <Button variant="outline" size="sm" onClick={props.onRetry}>
                Try again
              </Button>
            </AlertDescription>
          </Alert>
        </div>
      </ClubMap>
    </section>
  );
}

/**
 * The club panel's first row: the club's name, and for an admin the outline Edit club (gear),
 * which opens Club settings (UI Director, 2026-12-11: the owner could not find them).
 */
function ClubHeader(props: { name: string; admin: boolean }) {
  return (
    <div className={cn(panelSection, 'flex items-center gap-2')}>
      <p className="m-0 min-w-0 flex-1 truncate text-title">{props.name}</p>
      {props.admin ? (
        <Button asChild variant="outline">
          <a href={pageHref('settings')}>
            <Settings aria-hidden />
            {CLUB_SETTINGS.open}
          </a>
        </Button>
      ) : null}
    </div>
  );
}

/** Everything My club reads about the club; a list that failed to load is undefined. */
interface ClubDetails {
  members?: readonly Member[];
  stands?: readonly Stand[];
  zones?: readonly Zone[];
  /** The club's properties (each with its line, acreage and map pack). */
  properties?: readonly Property[];
  subscription?: Subscription | null;
  invites?: readonly Invite[];
  mapPacks?: readonly MapPack[];
  /** For a stand's recent harvests (StandDrawer). */
  harvests?: readonly Harvest[];
}

/** A stand, zone or property the club API saved, in the places as shown (replaced, or added). */
const savedPlace =
  <K extends 'stands' | 'zones' | 'properties'>(
    kind: K,
    place: NonNullable<ClubDetails[K]>[number],
  ) =>
  (details: ClubDetails): ClubDetails => {
    const list = details[kind] as readonly { id: string }[] | undefined;
    if (!list) return details;
    const kept = list.some((p) => p.id === place.id);
    return {
      ...details,
      [kind]: kept ? list.map((p) => (p.id === place.id ? place : p)) : [...list, place],
    };
  };

/**
 * A stand, zone or property the club API deleted, gone from the places as shown (a stand's zone
 * is where it stands, so a deleted zone's stands are in no zone at once), and a deleted
 * property's map packs are gone with it.
 */
const deletedPlace =
  (kind: 'stands' | 'zones' | 'properties', id: string) =>
  (details: ClubDetails): ClubDetails => ({
    ...details,
    properties:
      kind === 'properties' ? details.properties?.filter((p) => p.id !== id) : details.properties,
    mapPacks:
      kind === 'properties'
        ? details.mapPacks?.filter((m) => m.propertyId !== id)
        : details.mapPacks,
    stands: kind === 'stands' ? details.stands?.filter((s) => s.id !== id) : details.stands,
    zones: kind === 'zones' ? details.zones?.filter((a) => a.id !== id) : details.zones,
  });

/** One failed list must not blank the page: it reads as "not loaded" (undefined). */
const settle = <T,>(load: Promise<T>) => load.catch(() => undefined);

function useClubDetails(api: ClubApi) {
  return useAsync(
    async (): Promise<ClubDetails> => {
      const [members, stands, zones, properties, subscription, invites, mapPacks, harvests] =
        await Promise.all([
          settle(api.listMembers()),
          settle(api.listStands()),
          settle(api.listZones()),
          settle(api.listProperties()),
          settle(api.getSubscription()),
          settle(api.listInvites()),
          settle(api.listMapPacks()),
          settle(api.listHarvests()),
        ]);
      return { members, stands, zones, properties, subscription, invites, mapPacks, harvests };
    },
    [api],
    // A failed reload keeps the last good stands, zones and roster on the map (a 500 never wipes it).
    { keepLastOn: () => true, cache: 'clubDetails', what: "the club's stands, zones and members" },
  );
}

/** Where each kind of to-do is dealt with: a page of the admin, or on this map (null). */
const ACTION_PAGES: Record<NeedsYouAction, PagePath | null> = {
  billing: 'billing',
  roster: 'roster',
  mapPacks: 'maps',
  drawPropertyLine: null,
};

/** "412 acres, 3 stands, 2 zones": what the club holds, from what loaded. */
function clubFacts(club: Club, details: ClubDetails): string {
  return [
    club.acreage === undefined ? null : formatAcres(club.acreage),
    details.stands ? pluralize(details.stands.length, 'stand') : null,
    details.zones ? pluralize(details.zones.length, 'zone') : null,
  ]
    .filter(Boolean)
    .join(', ');
}

/** The bottom of the top pill, from the map's top edge, in px: what the plan fits under. */
const PILL_BOTTOM = mapChrome.inset + mapChrome.pill.height;

/**
 * What the web says in place of live positions, which only ever travel over the mesh: one line,
 * and a link to get the app.
 */
export const OUT_NOW_EMPTY = {
  line: 'Live in the app only.',
  link: 'Get the app',
} as const;

/** The overdue alert in one line, and (behind its details button) the whole rule. */
export const overdueLine = (graceMinutes: number) => ({
  line: `Overdue alert at sunset + ${graceMinutes} min.`,
  details: `The overdue alert goes to the club if anyone is still checked in at sunset plus ${pluralize(graceMinutes, 'minute')}.`,
  label: 'About the overdue alert',
});

/** The "+" menu beside Stands and zones: add a stand, a zone or a property. */
export const PLACES_MENU = EDIT_MENU.open.name;
/** Its visible word, beside the "+" (the start of its name, so voice control finds it). */
export const PLACES_MENU_LABEL = EDIT_MENU.open.label;

/** The map with nothing on it yet, for a member (an admin is offered the draw tool instead). */
export const MAP_EMPTY = {
  title: 'Nothing on the map yet',
  line: 'The properties, zones and stands show here once a club admin draws them.',
} as const;

/** The Stands and zones line for an admin whose club has no property yet. */
export const NO_LINE = `No property yet. Find the property on the map, then ${EDIT_MENU.addProperty}.`;

/** The peek's chip: how many to-dos need the admin. */
const needsYouChip = (n: number) => `${n} ${n === 1 ? 'needs' : 'need'} you`;

const lonLatOf = (p: { lon: number; lat: number }): [number, number] => [p.lon, p.lat];

/**
 * What an admin is changing on the map: a property (new or saved: its name, deeded acres and
 * line), a zone (new or saved), a stand, or a stand picked up with its menu's Move.
 */
type Edit =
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

/** Needs you with nothing in it. */
export const NEEDS_YOU_EMPTY = {
  title: 'Nothing needs you',
  line: 'Billing, guest passes, invites and map packs show here when they need you.',
} as const;

/**
 * The club on its map (docs/DESIGN.md "Map chrome"): the property line, zones and stands edge
 * to edge, with only the top pill, the icon stack and the footer line over it; beside it on a
 * desktop the side panel, and on phones and tablets the same panel as a bottom sheet. Nobody's
 * position is shown: positions only travel over the mesh, so "Out now" says where to see them.
 */
function ClubView(props: { api: ClubApi; club: Club; created: boolean; problem?: ReactNode }) {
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

/**
 * A section's head (redesign spec 6.4: 13/500 muted, 32 tall): its title, a count Badge with the
 * title's words (so the heading reads "Needs you 3"), and an action at the right.
 */
function SectionHead(props: {
  id: string;
  title: string;
  count?: number;
  action?: ReactNode;
  headingRef?: Ref<HTMLHeadingElement> | undefined;
}) {
  return (
    <div className={sectionHead}>
      <h2
        id={props.id}
        tabIndex={-1}
        ref={props.headingRef}
        className={cn(
          'm-0 flex min-w-0 flex-1 items-center justify-between gap-2 rounded-sm text-section-head',
          focusRing,
        )}
      >
        {props.title}
        {props.count === undefined ? null : (
          <>
            {' '}
            <Badge variant="secondary" size="count">
              {props.count}
            </Badge>
          </>
        )}
      </h2>
      {props.action}
    </div>
  );
}

/**
 * Said in Today before the club is anywhere on the map (UI Director, 2026-12-11), instead of
 * dashes: the times need a place.
 */
export const NO_SUN_YET =
  'Sunrise, sunset and the overdue alert appear once you draw your property line.';

/**
 * Today (redesign spec 6.4): the day, the 3-cell stat row (sunrise, sunset and when the overdue
 * alert goes out) and that rule in one line, its details behind an info button.
 */
function Today(props: {
  now: number;
  /** The sun times and overdue alert; null until the club is somewhere on the map. */
  conditions: ReactNode | null;
  graceMinutes: number | undefined;
}) {
  return (
    <section className={cn(panelSection, 'grid gap-3')} aria-labelledby="today">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="today" className="m-0 text-title">
          Today
        </h2>
        <span className="text-small text-muted-foreground">{formatWeekday(props.now)}</span>
      </div>
      {props.conditions ?? <p className="m-0 text-body text-muted-foreground">{NO_SUN_YET}</p>}
      {props.graceMinutes === undefined ? null : <OverdueLine graceMinutes={props.graceMinutes} />}
    </section>
  );
}

/** What the admin can do to the club's places: add and edit properties, stands and zones. */
interface PlacesAdmin {
  /** Below the cap (PROPERTIES_PER_CLUB_MAX): Add property is offered. */
  canAddProperty: boolean;
  onAddProperty: () => void;
  onProperty: (property: Property) => void;
  onAddStand: () => void;
  onAddZone: () => void;
  onZone: (zone: Zone) => void;
}

/**
 * Stands and zones: one header row (the title, then for an admin the ghost "+ Add" menu: Add
 * stand, Add zone and Add property), what the club holds, then a row per property, stand and
 * zone (its icon, name, Closed when it is, and a chevron). A property opens in the property
 * editor for an admin, and for a member picks it on the map (Fit fits it alone; again shows them
 * all); a stand opens its details; a zone opens in the zone editor for an admin.
 */
function Places(props: {
  facts: string;
  stands: readonly Stand[];
  zones: readonly Zone[];
  properties: readonly Property[];
  selectedPropertyId: string | null;
  onSelectProperty: (propertyId: string | null) => void;
  noLine: boolean;
  editing: boolean;
  onStand: (stand: Stand) => void;
  admin?: PlacesAdmin;
}) {
  const { admin } = props;
  const note = 'm-0 text-small text-muted-foreground';
  // Zones saved before the zone rule that break it: kept, flagged for the admin to fix.
  const fixes = admin
    ? zoneFindings(props.properties, props.zones)
    : new Map<string, ZoneFinding>();
  return (
    <section className={cn(panelSection, 'grid gap-1')} aria-labelledby="places">
      <SectionHead
        id="places"
        title="Stands and zones"
        action={admin && !props.editing ? <PlacesMenu admin={admin} /> : null}
      />
      {props.facts ? <p className={note}>{props.facts}</p> : null}
      {props.noLine ? <p className={note}>{NO_LINE}</p> : null}
      {admin && !admin.canAddProperty ? (
        <p className={note}>{PROPERTY_PROBLEMS.tooMany()}</p>
      ) : null}
      {props.stands.length || props.zones.length || props.properties.length ? (
        <ul className="m-0 mt-1 -mx-2 grid list-none p-0" aria-label="Stands and zones">
          {props.properties.map((property) => {
            const picked = property.id === props.selectedPropertyId;
            return (
              <PlaceRow
                key={property.id}
                icon={Pentagon}
                name={propertyLabel(property)}
                spoken={admin ? EDIT_MENU.edit : picked ? PROPERTY_PICK.picked : PROPERTY_PICK.pick}
                {...(admin ? {} : { pressed: picked })}
                onOpen={
                  admin
                    ? () => admin.onProperty(property)
                    : () => props.onSelectProperty(picked ? null : property.id)
                }
                disabled={props.editing}
              />
            );
          })}
          {props.stands.map((stand) => (
            <PlaceRow
              key={stand.id}
              icon={standIcon(stand.type)}
              name={stand.name}
              closed={!stand.active}
              onOpen={() => props.onStand(stand)}
              disabled={props.editing}
            />
          ))}
          {props.zones.map((zone) => (
            <PlaceRow
              key={zone.id}
              icon={SquareDashed}
              name={zone.name}
              fix={admin ? fixes.get(zone.id) : undefined}
              spoken={EDIT_MENU.edit}
              onOpen={admin ? () => admin.onZone(zone) : undefined}
              disabled={props.editing}
            />
          ))}
        </ul>
      ) : null}
    </section>
  );
}

/** The ghost "+ Add" menu beside Stands and zones (admins). */
function PlacesMenu(props: { admin: PlacesAdmin }) {
  const { admin } = props;
  const items: (readonly [string, () => void])[] = [
    [EDIT_MENU.addStand, admin.onAddStand],
    [EDIT_MENU.addZone, admin.onAddZone],
    ...(admin.canAddProperty ? [[EDIT_MENU.addProperty, admin.onAddProperty] as const] : []),
  ];
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button
              data-slot={MAP_SLOTS.placesAdd}
              variant="ghost"
              size="sm"
              aria-label={PLACES_MENU}
              className="-mr-2 text-foreground"
            >
              <Plus aria-hidden />
              {PLACES_MENU_LABEL}
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>{PLACES_MENU}</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end">
        {items.map(([label, act]) => (
          <DropdownMenuItem key={label} onSelect={act}>
            {label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** One property, stand or zone: its icon, name, Closed for a closed stand and, when it opens, a chevron. */
function PlaceRow(props: {
  icon: LucideIcon;
  name: string;
  /**
   * The button's name when it is not the name alone, built from the visible name so the spoken
   * name always holds what the row shows (WCAG 2.5.3): "Edit North 40", "Fit Home Farm · 320 acres".
   */
  spoken?: (name: string) => string;
  /** A row that picks (a property, for a member): whether it is picked. */
  pressed?: boolean;
  closed?: boolean;
  /** A zone saved before the zone rule that breaks it: Fix this zone, and what is wrong. */
  fix?: ZoneFinding | undefined;
  onOpen?: (() => void) | undefined;
  disabled?: boolean;
}) {
  const content = (
    <>
      {props.fix ? <TriangleAlert aria-hidden /> : <props.icon aria-hidden />}
      <span className="min-w-0 flex-1 truncate">{props.name}</span>
      {props.closed ? <StandStatus active={false} /> : null}
      {props.onOpen ? <ChevronRight aria-hidden /> : null}
    </>
  );
  return (
    <li>
      {props.onOpen ? (
        <button
          type="button"
          className={cn(
            listRow,
            'cursor-pointer disabled:cursor-default disabled:text-muted-foreground disabled:hover:bg-transparent',
          )}
          aria-label={props.spoken?.(props.name)}
          aria-pressed={props.pressed}
          onClick={props.onOpen}
          disabled={props.disabled}
        >
          {content}
        </button>
      ) : (
        <div className={cn(listRow, 'hover:bg-transparent')}>{content}</div>
      )}
      {props.fix ? <ZoneFixNote finding={props.fix} className="px-2 pb-2" /> : null}
    </li>
  );
}

/**
 * The map key: what each mark on the map means, folded away under one row so the panel keeps
 * its room. The marks are the map's own (PropertyLine, ZoneShape, StandMarker), drawn as the map
 * draws them: on its style's ground, in its theme and picture (Red light's reds), so they match.
 */
function MapKey(props: { drawing: ReturnType<typeof useMapDrawing> }) {
  const { drawing } = props;
  const swatch = (children: ReactNode) => (
    <svg
      {...{ [THEME_ATTRIBUTE]: drawing.theme, [MAP_STYLE_ATTRIBUTE]: drawing.style }}
      className="shrink-0 rounded-sm bg-(--map-style-ground)"
      width={48}
      height={32}
      viewBox="0 0 48 32"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
  const marker = (ring: boolean) =>
    swatch(
      <g transform="translate(24 16)">
        <StandMarker type="ladder" size={20} ring={ring} />
      </g>,
    );
  const rows: { key: string; mark: ReactNode; label: string }[] = [
    { key: 'line', mark: swatch(<PropertyLine d="M4 26 L16 6 L44 10" />), label: 'Property line' },
    {
      key: 'zone',
      mark: swatch(<ZoneShape d="M6 6 H42 V26 H6 Z" zone={drawing.picture.zone} />),
      label: 'Club zone',
    },
    { key: 'stand', mark: marker(false), label: 'Stand' },
    { key: 'selected', mark: marker(true), label: 'Stand you opened' },
  ];
  return (
    <details className={cn(panelSection, 'group/key py-2')}>
      <summary
        className={cn(
          listRow,
          '-mx-2 w-[calc(100%+1rem)] cursor-pointer list-none text-section-head text-muted-foreground [&::-webkit-details-marker]:hidden',
        )}
      >
        <span className="flex-1">Map key</span>
        <ChevronDown aria-hidden className="transition-transform group-open/key:rotate-180" />
      </summary>
      <ul className="m-0 grid list-none p-0">
        {rows.map((row) => (
          <li key={row.key} className="flex min-h-list-row items-center gap-3 text-body">
            {row.mark}
            <span>{row.label}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

/**
 * Who is out now: never known here (positions travel only over the mesh, and the web never
 * receives one), so one line says where to look, with a link to get the app.
 */
function OutNow() {
  return (
    <section className={cn(panelSection, 'grid gap-1')} aria-labelledby="out-now">
      <SectionHead id="out-now" title="Out now" />
      <p className="m-0 truncate text-small text-muted-foreground">
        {OUT_NOW_EMPTY.line}{' '}
        <Button asChild variant="link" className="text-small">
          <a href={DOWNLOAD_PATH}>{OUT_NOW_EMPTY.link}</a>
        </Button>
      </p>
    </section>
  );
}

/** When the overdue alert goes out, in one line; its details button gives the whole rule. */
function OverdueLine(props: { graceMinutes: number }) {
  const words = overdueLine(props.graceMinutes);
  return (
    <div className="flex items-center gap-1">
      <p className="m-0 min-w-0 flex-1 truncate text-small text-muted-foreground">{words.line}</p>
      <Popover>
        <Tooltip>
          <TooltipTrigger asChild>
            <PopoverTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={words.label}>
                <Info aria-hidden />
              </Button>
            </PopoverTrigger>
          </TooltipTrigger>
          <TooltipContent>{words.label}</TooltipContent>
        </Tooltip>
        <PopoverContent
          align="end"
          aria-label={words.label}
          className="w-[min(18rem,calc(100vw-2rem))]"
        >
          <p className="m-0 text-small">{words.details}</p>
        </PopoverContent>
      </Popover>
    </div>
  );
}

/** A to-do's tile (redesign spec 6.4): its tone's tint and icon, or quiet. */
const NEEDS_YOU_TILE: Record<NeedsYouKind, { icon: LucideIcon; tone: string }> = {
  paymentProblem: { icon: CreditCard, tone: 'bg-destructive-tint text-destructive' },
  subscriptionEnded: { icon: CreditCard, tone: 'bg-destructive-tint text-destructive' },
  subscriptionPaused: { icon: CreditCard, tone: 'bg-warning-tint text-warning' },
  noSubscription: { icon: CreditCard, tone: 'bg-secondary text-muted-foreground' },
  trialEnding: { icon: CreditCard, tone: 'bg-warning-tint text-warning' },
  subscriptionEnding: { icon: CreditCard, tone: 'bg-warning-tint text-warning' },
  noPropertyLine: { icon: PenLine, tone: 'bg-secondary text-muted-foreground' },
  noMapPack: { icon: Package, tone: 'bg-secondary text-muted-foreground' },
  mapPackFailed: { icon: Package, tone: 'bg-destructive-tint text-destructive' },
  guestPassEnding: { icon: Clock, tone: 'bg-warning-tint text-warning' },
  invitesNotUsed: { icon: UserPlus, tone: 'bg-secondary text-muted-foreground' },
};

/** The admin's to-dos (the shared needsYou rules), each with the way to deal with it. */
function NeedsYou(props: {
  items: readonly NeedsYouItem[];
  onDraw?: (() => void) | undefined;
  drawing?: boolean;
  /** The heading, focused when the peek's Badge opens the list. */
  headingRef?: Ref<HTMLHeadingElement>;
}) {
  return (
    <section className={cn(panelSection, 'grid gap-1')} aria-labelledby="needs-you">
      <SectionHead
        id="needs-you"
        title="Needs you"
        count={props.items.length}
        headingRef={props.headingRef}
      />
      {props.items.length === 0 ? (
        <Empty className="p-4">
          <EmptyHeader>
            <EmptyMedia>
              <CircleCheck aria-hidden />
            </EmptyMedia>
            <EmptyTitle role="heading" aria-level={3}>
              {NEEDS_YOU_EMPTY.title}
            </EmptyTitle>
            <EmptyDescription>{NEEDS_YOU_EMPTY.line}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="m-0 grid list-none divide-y divide-border p-0">
          {props.items.map((item) => {
            const page = ACTION_PAGES[item.action];
            const label = page ? PAGES.find((p) => p.path === page)!.label : null;
            const titleId = `needs-${item.id}`;
            const tile = NEEDS_YOU_TILE[item.kind];
            return (
              <li key={item.id} className="flex items-center gap-3 py-2.5">
                <span
                  aria-hidden
                  className={cn(
                    'grid size-7 shrink-0 place-items-center rounded-md [&_svg]:size-4',
                    tile.tone,
                  )}
                >
                  <tile.icon />
                </span>
                <div data-slot={MAP_SLOTS.needsYouText} className="min-w-0 flex-1">
                  <p id={titleId} className="m-0 text-body font-medium">
                    {item.title}
                  </p>
                  {item.detail ? (
                    <p className="m-0 text-small text-muted-foreground">{item.detail}</p>
                  ) : null}
                </div>
                {page && label ? (
                  <Button asChild variant="outline" size="sm">
                    <a href={pageHref(page)} aria-describedby={titleId}>
                      {label}
                    </a>
                  </Button>
                ) : item.action === 'drawPropertyLine' && props.onDraw ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={props.onDraw}
                    disabled={props.drawing}
                    aria-describedby={titleId}
                  >
                    {props.drawing ? 'Drawing' : 'Draw'}
                  </Button>
                ) : (
                  <span className="text-small whitespace-nowrap text-muted-foreground">
                    In the app
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/**
 * Members and the subscription at a glance, each a 40 px row linking to its page (the stand and
 * zone counts are Stands and zones' own line).
 */
function ClubSummary({ details }: { details: ClubDetails }) {
  const rows: { href: string; label: string; value: string }[] = [
    ...(details.members
      ? [{ href: pageHref('roster'), label: 'Members', value: String(details.members.length) }]
      : []),
    ...(details.subscription !== undefined
      ? [
          {
            href: pageHref('billing'),
            label: 'Subscription',
            value: subscriptionLabel(details.subscription),
          },
        ]
      : []),
  ];
  return (
    <section className={cn(panelSection, 'grid gap-1')} aria-labelledby="club-summary">
      <SectionHead id="club-summary" title="The club" />
      <ul className="m-0 -mx-2 grid list-none p-0" aria-label="Club summary">
        {rows.map((row) => (
          <li key={row.label}>
            <a className={listRow} href={row.href}>
              <span className="flex-1 text-muted-foreground">{row.label}</span>{' '}
              <span className="tabular-nums">{row.value}</span>
              <ChevronRight aria-hidden />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Inline errors, by the request schema's field path (the shared name rules' own words). */
const CREATE_ERRORS = {
  'club.name': CLUB_DETAILS_PROBLEMS.name,
  'admin.displayName': DISPLAY_NAME_PROBLEMS.empty,
  'admin.initials': INITIALS_PROBLEM,
} as const;
type CreateField = keyof typeof CREATE_ERRORS;

/**
 * Said once a club is made: its next step on Billing, in Billing's words (startPlanStep). No free
 * trial is promised to an account that used its own (trialAvailable), nor before the answer comes.
 */
function ClubCreated(props: { api: ClubApi }) {
  const trial = useAsync(() => props.api.getTrialAvailable(), [props.api], {
    what: 'the free trial',
  });
  return (
    <Alert variant="success">
      <CircleCheck aria-hidden />
      <AlertTitle>Club created</AlertTitle>
      <AlertDescription>
        {trial.status === 'loading' ? null : (
          <p className="m-0">
            {startPlanStep(trial.status === 'ready' && trial.value)} on{' '}
            <a className="font-medium text-current underline" href={pageHref('billing')}>
              Billing
            </a>
            .
          </p>
        )}
      </AlertDescription>
    </Alert>
  );
}

/** Create club refused: this account already created the most clubs one may (club_limit). */
export const CLUB_LIMIT_REACHED = `You have already created ${CLUBS_PER_USER_MAX} clubs, the most one account can.`;

function CreateClub(props: { api: ClubApi; onCreated: () => void; onCancel?: () => void }) {
  const [name, setName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [initials, setInitials] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invalid, setInvalid] = useState<Partial<Record<CreateField, string>>>({});
  const { ref: form, focusFirstInvalid } = useFirstInvalidFocus();
  /** A field changed: the last send's failure ("No connection") no longer stands (UI review 2026-12-09). */
  const edit = (set: (value: string) => void) => (value: string) => {
    set(value);
    setError(null);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    // A new try: the last one's failure goes, whatever this one finds.
    setError(null);
    // The shared request schema is the one rule (it trims and normalizes, as parseMemberProfile
    // does); the server checks the same.
    const request = ClubCreateRequestSchema.safeParse({
      club: { name },
      admin: { displayName, initials },
    });
    if (!request.success) {
      const fields: Partial<Record<CreateField, string>> = {};
      for (const issue of request.error.issues) {
        const field = issue.path.join('.') as CreateField;
        if (!(field in CREATE_ERRORS)) continue;
        // The name rules say which part they refuse (blank, too long, a character, a line break).
        fields[field] ??=
          field === 'admin.displayName'
            ? issue.message
            : textProblem([issue], CREATE_ERRORS[field]);
      }
      setInvalid(fields);
      focusFirstInvalid();
      return;
    }
    setInvalid({});
    setBusy(true);
    try {
      await props.api.createClub(request.data);
      props.onCreated();
    } catch (e) {
      setError(
        isOffline(e)
          ? NO_CONNECTION
          : e instanceof ClubApiRequestError && e.code === 'club_limit'
            ? CLUB_LIMIT_REACHED
            : 'Could not create the club. Try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <form ref={form} className={formColumn} onSubmit={(e) => void submit(e)} noValidate>
      <LabelledField label="Club name" error={invalid['club.name']}>
        {(a11y) => (
          <Input
            {...a11y}
            required
            maxLength={CLUB_NAME_MAX}
            value={name}
            onChange={(e) => edit(setName)(e.target.value)}
          />
        )}
      </LabelledField>
      <LabelledField
        label="Your name"
        hint={DISPLAY_NAME_PURPOSE}
        error={invalid['admin.displayName']}
      >
        {(a11y) => (
          <Input
            {...a11y}
            required
            maxLength={DISPLAY_NAME_MAX}
            value={displayName}
            onChange={(e) => edit(setDisplayName)(e.target.value)}
          />
        )}
      </LabelledField>
      <LabelledField label="Your initials" hint={INITIALS_HINT} error={invalid['admin.initials']}>
        {(a11y) => (
          <Input
            {...a11y}
            required
            maxLength={INITIALS_MAX}
            value={initials}
            onChange={(e) => edit(setInitials)(e.target.value)}
          />
        )}
      </LabelledField>
      <div className={formActions}>
        <BusyButton type="submit" busy={busy} busyLabel="Creating club…">
          Create club
        </BusyButton>
        {props.onCancel ? (
          <Button type="button" variant="ghost" onClick={props.onCancel}>
            Cancel
          </Button>
        ) : null}
      </div>
      {error ? (
        <p className={formError} role="alert">
          {error}
        </p>
      ) : null}
      <p className={formNote}>Next, start the club plan on the Billing page.</p>
    </form>
  );
}
