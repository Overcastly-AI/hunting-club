import {
  EDIT_MENU,
  PROPERTY_PICK,
  PROPERTY_PROBLEMS,
  propertyLabel,
  zoneFindings,
  type Property,
  type Stand,
  type Zone,
  type ZoneFinding,
} from '@huntclub/shared';
import { Button } from '@huntclub/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@huntclub/ui/components/dropdown-menu';
import { Tooltip, TooltipContent, TooltipTrigger } from '@huntclub/ui/components/tooltip';
import { cn } from '@huntclub/ui/lib/utils';
import {
  ChevronRight,
  Pentagon,
  Plus,
  SquareDashed,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { StandStatus } from '../components/StandStatus';
import { standIcon } from '../components/standIcons';
import { ZoneFixNote } from '../components/ZoneFixNote';
import { panelSection } from '../map/classes';
import { MAP_SLOTS } from '../map/slots';
import { listRow } from '../shell/listRow';
import { NO_LINE, PLACES_MENU, PLACES_MENU_LABEL } from './myClubCopy';
import { SectionHead } from './SectionHead';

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

/** What Stands and zones shows, and what a row does when it opens. */
interface PlacesProps {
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
}

/** A row per property, stand and zone. */
function PlaceRows(props: PlacesProps) {
  const { admin } = props;
  // Zones saved before the zone rule that break it: kept, flagged for the admin to fix.
  const fixes = admin
    ? zoneFindings(props.properties, props.zones)
    : new Map<string, ZoneFinding>();
  return (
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
  );
}

/**
 * Stands and zones: one header row (the title, then for an admin the ghost "+ Add" menu: Add
 * stand, Add zone and Add property), what the club holds, then a row per property, stand and
 * zone (its icon, name, Closed when it is, and a chevron). A property opens in the property
 * editor for an admin, and for a member picks it on the map (Fit fits it alone; again shows them
 * all); a stand opens its details; a zone opens in the zone editor for an admin.
 */
export function Places(props: PlacesProps) {
  const { admin } = props;
  const note = 'm-0 text-small text-muted-foreground';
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
        <PlaceRows {...props} />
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
