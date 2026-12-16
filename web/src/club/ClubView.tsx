import { THEME_ATTRIBUTE } from '@huntclub/design';
import { clubTimeZone } from '@huntclub/shared';
import { PortalTheme } from '@huntclub/ui/lib/portalTheme';
import { isLoading } from '../components/useAsync';
import { clubPanel, clubViewGrid } from '../map/classes';
import { EditSlotsContext } from '../map/editSlots';
import { MapSheet } from '../map/MapSheet';
import { MAP_SLOTS } from '../map/slots';
import { StandDrawer } from '../map/StandDrawer';
import { ClubPanel } from './ClubPanel';
import { ClubPeek, EditBar } from './ClubPeek';
import { ClubViewMap } from './ClubViewMap';
import { type ClubViewProps, type ClubViewState, useClubView } from './useClubView';

/** The club panel: beside the map on a desktop, else a bottom sheet over it. */
function ClubSide({ view }: { view: ClubViewState }) {
  const { sheet } = view;
  const { edit } = view.editor;
  const { surfaces } = view.look;
  if (sheet.wide)
    return (
      <PortalTheme.Provider value={surfaces}>
        <aside
          data-slot={MAP_SLOTS.clubPanel}
          aria-label="Club panel"
          className={clubPanel}
          {...{ [THEME_ATTRIBUTE]: surfaces }}
        >
          {edit ? (
            <div className="border-b border-border px-4 py-1">
              <EditBar view={view} />
            </div>
          ) : null}
          <ClubPanel view={view} />
        </aside>
      </PortalTheme.Provider>
    );
  return (
    <MapSheet
      label="Club panel"
      detent={sheet.detent}
      onDetent={view.raise}
      mapWidth={sheet.sectionSize.width}
      mapHeight={sheet.sectionSize.height}
      summary={edit ? <EditBar view={view} /> : <ClubPeek view={view} />}
      surface={view.chrome.surface}
      // At full only the grabber heads it: the tab bar's page already names the club.
      fullSummary={edit !== null}
      reveal={sheet.reveal}
      theme={surfaces}
    >
      <ClubPanel view={view} />
    </MapSheet>
  );
}

/**
 * The club on its map (docs/DESIGN.md "Map chrome"): the property line, zones and stands edge
 * to edge, with only the top pill, the icon stack and the footer line over it; beside it on a
 * desktop the side panel, and on phones and tablets the same panel as a bottom sheet. Nobody's
 * position is shown: positions only travel over the mesh, so "Out now" says where to see them.
 */
export function ClubView(props: ClubViewProps) {
  const view = useClubView(props);
  const { edit } = view.editor;
  return (
    <EditSlotsContext.Provider value={view.slots}>
      <section
        ref={view.sheet.sectionRef}
        data-slot={MAP_SLOTS.clubView}
        data-editing={edit ? edit.kind : undefined}
        className={clubViewGrid}
        aria-labelledby="club-title"
        // Its stands, zones and properties are still loading (or loading again behind what
        // was last loaded): the map and panel fill in.
        aria-busy={isLoading(view.details) || undefined}
      >
        <ClubViewMap view={view} />
        <ClubSide view={view} />
        <PortalTheme.Provider value={view.look.surfaces}>
          <StandDrawer
            stand={view.stand}
            onClose={() => view.setStandId(null)}
            zones={view.loaded.zones}
            harvests={view.loaded.harvests}
            members={view.loaded.members}
            timeZone={clubTimeZone(view.places.club)}
            onEdit={view.canDraw ? view.editor.startStand : undefined}
          />
        </PortalTheme.Provider>
      </section>
    </EditSlotsContext.Provider>
  );
}
