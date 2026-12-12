import { canAddProperty } from '@huntclub/shared';
import { cn } from '@huntclub/ui/lib/utils';
import { ConditionsStrip } from '../components/ConditionsStrip';
import { Loadable } from '../components/Loadable';
import { panelSection } from '../map/classes';
import { YourNamePrompt } from '../pages/YourName';
import { type ClubDetails } from './clubDetails';
import { ClubCreated } from './ClubCreated';
import { ClubHeader } from './ClubHeader';
import { ClubSummary } from './ClubSummary';
import { MapKey } from './MapKey';
import { NeedsYou } from './NeedsYou';
import { OutNow } from './OutNow';
import { Places } from './Places';
import { Today } from './Today';
import { type ClubViewState } from './useClubView';

/** Said at the panel's top: the club was just made, or what name you go by is asked. */
function PanelNotes({ view }: { view: ClubViewState }) {
  const { me, askName, setNameDone, reloadShell } = view.you;
  if (!(view.created || (askName && me))) return null;
  return (
    <div className={cn(panelSection, 'grid gap-4')}>
      {view.created ? <ClubCreated api={view.api} /> : null}
      {askName && me ? (
        <YourNamePrompt
          api={view.api}
          me={me}
          onDone={() => {
            setNameDone(true);
            view.details.reload();
            reloadShell(); // the account menu shows the new name
          }}
        />
      ) : null}
    </div>
  );
}

/** Stands and zones, with what an admin can add and edit there. */
function PanelPlaces({ view, value }: { view: ClubViewState; value: ClubDetails }) {
  const { editor, places, canDraw } = view;
  const { properties } = places;
  return (
    <Places
      facts={places.facts}
      stands={value.stands ?? []}
      zones={value.zones ?? []}
      properties={properties}
      selectedPropertyId={view.propertyId}
      onSelectProperty={view.setPropertyId}
      noLine={canDraw && !places.club.boundary}
      editing={editor.edit !== null}
      onStand={(s) => view.setStandId(s.id)}
      {...(canDraw
        ? {
            admin: {
              canAddProperty: canAddProperty(properties.length),
              onAddProperty: editor.startDraw,
              onProperty: editor.startProperty,
              onAddStand: () => editor.startStand(null),
              onAddZone: () => editor.startZone(null),
              onZone: editor.startZone,
            },
          }
        : {})}
    />
  );
}

/** The panel's sections once the club's details load. */
function PanelLists({ view, value }: { view: ClubViewState; value: ClubDetails }) {
  const { edit } = view.editor;
  return (
    <>
      <NeedsYou
        items={view.todo ?? []}
        onDraw={view.canDraw ? view.editor.startDraw : undefined}
        drawing={edit?.kind === 'property' && !edit.property}
        headingRef={view.needsHeading}
      />
      <OutNow />
      <PanelPlaces view={view} value={value} />
      <ClubSummary details={value} />
      <MapKey drawing={view.look.drawing} />
    </>
  );
}

/** The club panel: beside the map on a desktop, else the bottom sheet's body. */
export function ClubPanel({ view }: { view: ClubViewState }) {
  const { edit } = view.editor;
  const { place, sun, overdue, club } = view.places;
  return (
    <>
      <div ref={view.sheet.setBodySlot} hidden={!edit} />
      {edit ? null : <ClubHeader name={club.name} admin={view.canDraw} />}
      <PanelNotes view={view} />
      <Today
        now={view.now}
        conditions={place ? <ConditionsStrip sun={sun} overdueAt={overdue} /> : null}
        graceMinutes={overdue === undefined ? undefined : club.overdueGraceMinutes}
      />
      <Loadable state={view.details} skeleton="panel">
        {(value) => <PanelLists view={view} value={value} />}
      </Loadable>
    </>
  );
}
