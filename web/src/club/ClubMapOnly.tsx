import { mapChrome } from '@huntclub/design';
import { Alert, AlertDescription } from '@huntclub/ui/components/alert';
import { Button } from '@huntclub/ui/components/button';
import { cn } from '@huntclub/ui/lib/utils';
import { CircleAlert } from 'lucide-react';
import type { ClubApi } from '../api/types';
import { usePageHeadingFocus } from '../components/Page';
import { useClubBasemap } from '../map/basemap';
import { clubMapPlace, clubViewGrid } from '../map/classes';
import { ClubMap } from '../map/ClubMap';
import { mapProblemPlace } from './clubViewLayout';
import { MY_CLUB_TITLE } from './myClubCopy';

/**
 * My club when the club could not be loaded at all: the map with its basemap, layers and search
 * (they need no club data), and why over it with Try again.
 */
export function ClubMapOnly(props: { api: ClubApi; problem: string; onRetry: () => void }) {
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
