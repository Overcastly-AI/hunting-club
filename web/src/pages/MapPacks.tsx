import { CLUB_PRICING, clubPlanState, type ClubPlanState, type Property } from '@huntclub/shared';
import { Alert, AlertDescription } from '@huntclub/ui/components/alert';
import { Button } from '@huntclub/ui/components/button';
import { CreditCard, Info, Map as MapIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { NoClubError, type ClubApi } from '../api/types';
import { EmptyState } from '../components/EmptyState';
import { Loadable } from '../components/Loadable';
import { Page } from '../components/Page';
import { QUERIES } from '../components/queryCache';
import { isOffline, useAsync } from '../components/useAsync';
import { usePollWhile, useRefreshOnFocus } from '../components/usePolling';
import { pageHref } from '../shell/routes';
import { allTooBig, BUILD_MINUTES, BuildDialog, TooBig } from './MapPackBuild';
import { PackGrid, type PackBlocker } from './PackGrid';

/** Where a property is drawn: Add property on My club's map (admins). */
export const DRAW_LINE_FIRST =
  'Add it on the My club map. A map pack covers exactly that property.';

/** A club without an open plan: what it needs before it can build (Billing has the button). */
export const PLAN_NEEDED = {
  title: 'Map packs come with a club plan',
  none: `Start the ${CLUB_PRICING.trialDays}-day free trial in Billing to build one.`,
  lapsed:
    'Renew the club plan in Billing to build a new one. Map packs already built keep working.',
} as const;

/**
 * The club's properties, packs and plan, checked again while a pack builds and whenever the tab
 * comes back. A build just asked for counts as building until the next list (which shows it).
 */
function useMapPacks(api: ClubApi) {
  const state = useAsync(
    async () => {
      // No club yet: nothing to list, and the page asks for a club first.
      const club = await api.getClub();
      if (!club) throw new NoClubError();
      const [packs, subscription, properties] = await Promise.all([
        api.listMapPacks(),
        api.getSubscription(),
        api.listProperties(),
      ]);
      const active = properties.filter((p) => p.active !== false);
      // Map packs are a club plan feature: the same rule the club service checks.
      return [active, packs, clubPlanState(subscription, Date.now())] as const;
    },
    [api],
    { keepLastOn: isOffline, cache: QUERIES.mapPacks, what: 'the map packs' },
  );
  const [requested, setRequested] = useState(false);
  const packs = state.status === 'ready' ? state.value[1] : undefined;
  useEffect(() => setRequested(false), [packs]);
  const building = requested || (packs?.some((p) => p.status === 'building') ?? false);
  usePollWhile(building, state.reload);
  useRefreshOnFocus(state.reload);
  const started = () => {
    setRequested(true);
    state.reload();
  };
  return { state, building, started };
}

/**
 * Offline map packs of the club's properties, one per property and basemap (redesign spec 6.6):
 * members download ready ones in the app. The header's Build map pack opens the build Dialog (the
 * property, a basemap and its estimate); the cloud builds the pack in the background, and each
 * pack is a Card in a two-column grid, named by its property.
 */
export function MapPacks(props: { api: ClubApi }) {
  const { state, building, started } = useMapPacks(props.api);
  // The club service refused a build for the club's plan (it ended since the page loaded).
  const [lapsed, setLapsed] = useState(false);
  const ready = state.status === 'ready' ? state.value : null;
  const blocker = ready ? buildBlocker(ready[0], lapsed ? 'lapsed' : ready[2]) : null;
  return (
    <Page
      title="Map packs"
      description="Offline maps members download before they go. Maps work with no cell service."
      actions={
        ready && blocker === 'canBuild' ? (
          <BuildDialog
            api={props.api}
            properties={ready[0]}
            building={building}
            onStarted={started}
            onLapsed={() => setLapsed(true)}
          />
        ) : null
      }
    >
      <Loadable state={state} skeleton="table">
        {([properties, packs, plan]) => (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
            <Blocker properties={properties} plan={lapsed ? 'lapsed' : plan} />
            {blocker === 'canBuild' && allTooBig(properties) ? (
              <TooBig estimate={allTooBig(properties)!} />
            ) : null}
            {building ? <BuildingNote /> : null}
            <PackGrid packs={packs} properties={properties} blocker={blocker ?? 'canBuild'} />
          </div>
        )}
      </Loadable>
    </Page>
  );
}

/** Said while a pack builds: how long it may take, and that the list checks itself. */
function BuildingNote() {
  return (
    <Alert variant="info">
      <Info aria-hidden />
      <AlertDescription>
        A map pack is being built. It can take up to {BUILD_MINUTES}; this list updates on its own.
      </AlertDescription>
    </Alert>
  );
}

/** What stands between the club and a new pack, if anything: the plan first, then a property. */
function buildBlocker(properties: readonly Property[], plan: ClubPlanState): PackBlocker {
  if (plan !== 'open') return 'needsPlan';
  return properties.length ? 'canBuild' : 'needsLine';
}

/** The plan or the property a new pack needs, in place of Build map pack. */
function Blocker(props: { properties: readonly Property[]; plan: ClubPlanState }) {
  // No open plan: say so up front instead of offering a build the club service refuses.
  if (props.plan !== 'open')
    return (
      <EmptyState
        placement="page"
        icon={CreditCard}
        title={PLAN_NEEDED.title}
        titleAs="h2"
        action={
          <Button asChild>
            <a href={pageHref('billing')}>Go to Billing</a>
          </Button>
        }
      >
        {PLAN_NEEDED[props.plan]}
      </EmptyState>
    );
  // No estimate without a property; it is drawn on My club's map.
  if (!props.properties.length)
    return (
      <EmptyState
        placement="page"
        icon={MapIcon}
        title="Add a property first"
        titleAs="h2"
        action={
          <Button asChild>
            <a href={pageHref('club')}>Go to My club</a>
          </Button>
        }
      >
        {DRAW_LINE_FIRST}
      </EmptyState>
    );
  return null;
}
