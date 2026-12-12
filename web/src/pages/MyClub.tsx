import { CLUB_SETTINGS, CREATE_CLUB } from '@huntclub/shared';
import { useState } from 'react';
import type { ClubApi } from '../api/types';
import { Loadable } from '../components/Loadable';
import { Page } from '../components/Page';
import { useAsync } from '../components/useAsync';
import { PAGE_COLUMN } from '../shell/layout';
import { useReloadShell } from '../shell/shellClub';
import { ClubMapOnly } from '../club/ClubMapOnly';
import { ClubView } from '../club/ClubView';
import { CreateClub } from '../club/CreateClub';
import { MapProblem } from '../club/MapProblem';
import { MY_CLUB_TITLE } from '../club/myClubCopy';
import { useAnotherClub } from '../club/useAnotherClub';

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
              description={CREATE_CLUB.description}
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
