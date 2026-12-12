import { mapPackMeta } from '@huntclub/design';
import {
  BASEMAP_IDS,
  BASEMAPS,
  basemapBySource,
  CLUB_MAP_PACK_ON_PHONES,
  CLUB_PRICING,
  ClubApiRequestError,
  clubPlanState,
  estimateClubPack,
  formatBytes,
  MAP_PACK_BUILD,
  MAP_PACK_LIMITS,
  type BasemapId,
  type ClubPlanState,
  type MapPack,
  type Polygon,
  type Property,
  errorText,
  requestFailedMessage,
} from '@huntclub/shared';
import { Alert, AlertDescription, AlertTitle } from '@huntclub/ui/components/alert';
import { Badge } from '@huntclub/ui/components/badge';
import { Button } from '@huntclub/ui/components/button';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@huntclub/ui/components/card';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@huntclub/ui/components/dialog';
import {
  CircleAlert,
  CircleCheck,
  CreditCard,
  Info,
  Map as MapIcon,
  PackagePlus,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { NoClubError, type ClubApi } from '../api/types';
import { BusyButton } from '../components/BusyButton';
import { ChoiceGroup } from '../components/ChoiceGroup';
import { EmptyState } from '../components/EmptyState';
import { FactList } from '../components/FactList';
import { formNote } from '../components/formText';
import { Loadable } from '../components/Loadable';
import { Page } from '../components/Page';
import { MAP_PACK_ICON } from '../components/pageIcons';
import { QUERIES } from '../components/queryCache';
import { isOffline, useAsync } from '../components/useAsync';
import { usePollWhile, useRefreshOnFocus } from '../components/usePolling';
import { formatDate } from '../format';
import { pageHref } from '../shell/routes';

/** Where a property is drawn: Add property on My club's map (admins). */
export const DRAW_LINE_FIRST =
  'Add it on the My club map. A map pack covers exactly that property.';

/** How long a build may take, in words ("15 minutes"). */
const BUILD_MINUTES = `${Math.ceil(MAP_PACK_BUILD.timeoutSeconds / 60)} minutes`;

type RequestState = { kind: 'idle' } | { kind: 'busy' } | { kind: 'error'; message: string };

/** A club without an open plan: what it needs before it can build (Billing has the button). */
export const PLAN_NEEDED = {
  title: 'Map packs come with a club plan',
  none: `Start the ${CLUB_PRICING.trialDays}-day free trial in Billing to build one.`,
  lapsed:
    'Renew the club plan in Billing to build a new one. Map packs already built keep working.',
} as const;

/** Plain words for the club API's refusals of a pack request (club_inactive shows the plan). */
function requestError(error: unknown): string {
  if (error instanceof ClubApiRequestError) {
    switch (error.code) {
      case 'conflict':
        return errorText(
          'A map pack is already being built.',
          `Try again when it is done (up to ${BUILD_MINUTES}).`,
        );
      case 'invalid':
        return errorText(
          "The club service didn't accept this map pack.",
          'Check the property and basemap, then try again.',
        );
      case 'not_configured':
        return errorText('Map packs are not set up yet.', 'Check back soon.');
    }
  }
  return requestFailedMessage(errorText('Could not start the map pack.'), error);
}

/**
 * Offline map packs of the club's properties, one per property and basemap (redesign spec 6.6):
 * members download ready ones in the app. The header's Build map pack opens the build Dialog (the
 * property, a basemap and its estimate); the cloud builds the pack in the background, and each
 * pack is a Card in a two-column grid, named by its property.
 */
export function MapPacks(props: { api: ClubApi }) {
  const state = useAsync(
    async () => {
      // No club yet: nothing to list, and the page asks for a club first.
      const club = await props.api.getClub();
      if (!club) throw new NoClubError();
      const [packs, subscription, properties] = await Promise.all([
        props.api.listMapPacks(),
        props.api.getSubscription(),
        props.api.listProperties(),
      ]);
      const active = properties.filter((p) => p.active !== false);
      // Map packs are a club plan feature: the same rule the club service checks.
      return [active, packs, clubPlanState(subscription, Date.now())] as const;
    },
    [props.api],
    { keepLastOn: isOffline, cache: QUERIES.mapPacks, what: 'the map packs' },
  );
  // A build was just asked for: it counts as building until the next list (which shows it).
  const [requested, setRequested] = useState(false);
  // The club service refused a build for the club's plan (it ended since the page loaded).
  const [lapsed, setLapsed] = useState(false);
  const packs = state.status === 'ready' ? state.value[1] : undefined;
  useEffect(() => setRequested(false), [packs]);
  const building = requested || (packs?.some((p) => p.status === 'building') ?? false);
  // The list checks itself while a pack builds, and whenever the tab comes back.
  usePollWhile(building, state.reload);
  useRefreshOnFocus(state.reload);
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
            onStarted={() => {
              setRequested(true);
              state.reload();
            }}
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
            {building ? (
              <Alert variant="info">
                <Info aria-hidden />
                <AlertDescription>
                  A map pack is being built. It can take up to {BUILD_MINUTES}; this list updates on
                  its own.
                </AlertDescription>
              </Alert>
            ) : null}
            <PackGrid packs={packs} properties={properties} blocker={blocker ?? 'canBuild'} />
          </div>
        )}
      </Loadable>
    </Page>
  );
}

/** What stands between the club and a new pack, if anything: the plan first, then a property. */
function buildBlocker(
  properties: readonly Property[],
  plan: ClubPlanState,
): keyof typeof EMPTY_PACKS_BODY {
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

type Estimate = ReturnType<typeof estimateClubPack>;

/** The smallest estimate when no basemap fits in one pack (the club service refuses it), else null. */
function tooBig(boundary: Polygon): Estimate | null {
  const estimates = BASEMAP_IDS.map((basemap) => estimateClubPack(boundary, { basemap }));
  return estimates.every((e) => e.overLimit !== null)
    ? estimates.reduce((a, b) => (b.tiles < a.tiles ? b : a))
    : null;
}

/** The smallest estimate when every property is too big for one pack, else null. */
function allTooBig(properties: readonly Property[]): Estimate | null {
  const estimates = properties.map((p) => tooBig(p.boundary));
  return estimates.every((e) => e !== null)
    ? estimates.reduce((a, b) => (b.tiles < a.tiles ? b : a))
    : null;
}

/** A property too big for one pack, with the limits: said before asking the club service. */
function TooBig(props: { estimate: Estimate }) {
  return (
    <Alert variant="destructive" role="alert">
      <CircleAlert aria-hidden />
      <AlertTitle>Too big for one map pack</AlertTitle>
      <AlertDescription>
        About {props.estimate.tiles.toLocaleString('en-US')} map tiles, and a pack can hold{' '}
        {MAP_PACK_LIMITS.maxTiles.toLocaleString('en-US')} tiles and{' '}
        {formatBytes(MAP_PACK_LIMITS.maxBytes)}.
      </AlertDescription>
    </Alert>
  );
}

/**
 * The build Dialog: the property (when the club has several), the basemap and its estimate (the
 * club service's own rule), then Start building.
 */
function BuildDialog(props: {
  api: ClubApi;
  properties: readonly Property[];
  building: boolean;
  onStarted: () => void;
  onLapsed: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const property = props.properties.find((p) => p.id === picked) ?? props.properties[0]!;
  const [basemap, setBasemap] = useState<BasemapId>(BASEMAP_IDS[0]!);
  const [request, setRequest] = useState<RequestState>({ kind: 'idle' });
  const estimate = estimateClubPack(property.boundary, { basemap });
  const blocked = props.building || allTooBig(props.properties) !== null;

  const build = async () => {
    setRequest({ kind: 'busy' });
    try {
      await props.api.requestMapPack(property.id, basemap);
      setRequest({ kind: 'idle' });
      setOpen(false);
      props.onStarted();
    } catch (error) {
      setRequest({ kind: 'idle' });
      if (error instanceof ClubApiRequestError && error.code === 'club_inactive') {
        setOpen(false);
        props.onLapsed();
      } else setRequest({ kind: 'error', message: requestError(error) });
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setRequest({ kind: 'idle' });
      }}
    >
      <DialogTrigger asChild>
        {/* One build at a time; none when no basemap fits in one pack. */}
        <Button disabled={blocked}>
          <PackagePlus aria-hidden />
          {BUILD_MAP_PACK}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-dialog">
        <DialogHeader>
          <DialogTitle>{BUILD_MAP_PACK}</DialogTitle>
          <DialogDescription>
            A pack covers one of the club's properties. {CLUB_MAP_PACK_ON_PHONES}
          </DialogDescription>
        </DialogHeader>
        {props.properties.length > 1 ? (
          <ChoiceGroup<string>
            label="Property"
            choices={props.properties.map((p) => ({ value: p.id, label: p.name }))}
            value={property.id}
            onChange={(id) => {
              setPicked(id);
              setRequest({ kind: 'idle' });
            }}
          />
        ) : null}
        <ChoiceGroup<BasemapId>
          label="Basemap"
          choices={BASEMAP_IDS.map((id) => ({ value: id, label: BASEMAPS[id].label }))}
          value={basemap}
          onChange={(id) => {
            setBasemap(id);
            setRequest({ kind: 'idle' });
          }}
        />
        {estimate.overLimit ? (
          <TooBig estimate={estimate} />
        ) : (
          <FactList
            label="Estimate"
            facts={[
              { label: 'Map tiles', value: `About ${estimate.tiles.toLocaleString('en-US')}` },
              { label: 'Download', value: `About ${formatBytes(estimate.bytes)}` },
            ]}
          />
        )}
        {request.kind === 'error' ? (
          <Alert variant="destructive" role="alert">
            <CircleAlert aria-hidden />
            <AlertDescription>{request.message}</AlertDescription>
          </Alert>
        ) : null}
        <p className={formNote}>Building takes a few minutes, up to {BUILD_MINUTES}.</p>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </DialogClose>
          <BusyButton
            busy={request.kind === 'busy'}
            busyLabel="Starting…"
            icon={<MAP_PACK_ICON aria-hidden />}
            disabled={estimate.overLimit !== null}
            onClick={() => void build()}
          >
            {START_BUILD}
          </BusyButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The header's button and the Dialog it opens. */
export const BUILD_MAP_PACK = 'Build map pack';

/** The Dialog's button that asks the cloud for the pack. */
export const START_BUILD = 'Start building';

/** A pack's Badge, the date that goes with its state, and why a build failed. */
function packState(p: MapPack) {
  switch (p.status) {
    case 'building':
      return {
        badge: <Badge variant="info">Being built</Badge>,
        when: `Started ${formatDate(p.createdAt)}`,
      };
    case 'ready':
      return {
        badge: (
          <Badge variant="success">
            <CircleCheck aria-hidden />
            Ready
          </Badge>
        ),
        when: `Built ${formatDate(p.builtAt)}`,
        size: formatBytes(p.sizeBytes),
      };
    case 'failed':
      return {
        badge: <Badge variant="destructive">Failed</Badge>,
        when: `Failed ${formatDate(p.updatedAt)}`,
        reason: p.reason,
      };
  }
}

/** What the empty list says: it points at the build control only when the page shows one. */
const EMPTY_PACKS_BODY = {
  canBuild: `Use ${BUILD_MAP_PACK} above. It takes a few minutes.`,
  needsLine: 'Add a property on the My club map first, then build one here.',
  needsPlan: 'Built packs show here once the club has a plan. Start one in Billing.',
} as const;

/** What comes once the first pack is built. */
const FIRST_PACK_STEPS = [
  'Members download it in the app before they head out.',
  'Their map then shows the property with no cell service.',
] as const;

/** The packs' list name, for screen readers. */
export const PACK_LIST = 'Club map packs, newest first';

/** A pack's card title: its property and basemap ("Home Farm, Aerial"), the basemap alone for one property. */
const packTitle = (basemap: string, property: string | undefined) =>
  property ? `${property}, ${basemap}` : basemap;

function PackGrid(props: {
  packs: readonly MapPack[];
  properties: readonly Property[];
  blocker: keyof typeof EMPTY_PACKS_BODY;
}) {
  const several = props.properties.length > 1;
  const packs = [...props.packs].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (!packs.length)
    return (
      <EmptyState
        icon={MAP_PACK_ICON}
        title="No map packs yet"
        titleAs="h2"
        placement="page"
        steps={props.blocker === 'canBuild' ? FIRST_PACK_STEPS : undefined}
      >
        {EMPTY_PACKS_BODY[props.blocker]}
      </EmptyState>
    );
  return (
    <ul aria-label={PACK_LIST} className="m-0 grid list-none gap-4 p-0 docked:grid-cols-2">
      {packs.map((p) => {
        const { badge, when, size, reason } = {
          size: undefined,
          reason: undefined,
          ...packState(p),
        };
        const name = packTitle(
          basemapBySource(p.source)?.label ?? p.source,
          several ? props.properties.find((x) => x.id === p.propertyId)?.name : undefined,
        );
        return (
          <li key={p.id} data-slot="map-pack" className="contents">
            <Card className="relative overflow-hidden">
              {p.status === 'building' ? (
                // No progress is reported: a 4 px bar that says it is under way.
                <span
                  role="progressbar"
                  aria-label={`${name} map pack being built`}
                  className="absolute inset-x-0 top-0 h-1 bg-muted"
                >
                  <span className="block h-full w-1/3 animate-pulse bg-foreground motion-reduce:animate-none" />
                </span>
              ) : null}
              <CardHeader className="items-center">
                <CardTitle role="heading" aria-level={2}>
                  {name}
                </CardTitle>
                <CardAction className="self-center">{badge}</CardAction>
              </CardHeader>
              <CardContent className="grid gap-1">
                <p className="m-0 text-small text-muted-foreground tabular-nums">
                  {mapPackMeta(when, size)}
                </p>
                {reason ? <p className="m-0 text-body">{reason}</p> : null}
              </CardContent>
            </Card>
          </li>
        );
      })}
    </ul>
  );
}
