import { mapChrome } from '@huntclub/design';
import { nextTimeReadout } from '@huntclub/shared';
import { AlarmClock, Sunset } from 'lucide-react';
import { ConditionsStrip } from '../components/ConditionsStrip';
import { ClubMap } from '../map/ClubMap';
import { MapPill } from '../map/MapPill';
import { mapProblemPlace } from './clubViewLayout';
import { clubViewMapProps } from './clubViewMapProps';
import { type ClubViewState } from './useClubView';

/**
 * The top pill: an editor's goes in its slot. At rest a desktop has no pill (docs/DESIGN.md
 * "Map chrome" 2): the side panel's Today section shows the same times.
 */
function ClubPill({ view }: { view: ClubViewState }) {
  const { place, sun, overdue } = view.places;
  const { now } = view;
  if (view.editor.edit) return <div ref={view.sheet.setPillSlot} className="contents" />;
  // With nowhere on the map yet there are no sun times: no pill of dashes.
  if (view.sheet.wide || !place) return null;
  return (
    <MapPill
      next={nextTimeReadout(sun, overdue, now)}
      icon={sun.untilSunset || overdue === undefined || overdue <= now ? Sunset : AlarmClock}
      card={<ConditionsStrip sun={sun} overdueAt={overdue} compact />}
    />
  );
}

/** The club's map, edge to edge, with its heading, any load problem and the pill over it. */
export function ClubViewMap({ view }: { view: ClubViewState }) {
  return (
    <ClubMap {...clubViewMapProps(view)}>
      {/* The sidebar (desktop) or the tab bar's page (phones) names the club; here it is the
          page's heading for screen readers, and the pill shows only the next time. */}
      <h1 id="club-title" className="sr-only" tabIndex={-1} ref={view.heading}>
        {view.places.club.name}
      </h1>
      {view.problem ? (
        <div className={mapProblemPlace} style={{ top: view.chrome.pillBottom + mapChrome.inset }}>
          {view.problem}
        </div>
      ) : null}
      <ClubPill view={view} />
    </ClubMap>
  );
}
