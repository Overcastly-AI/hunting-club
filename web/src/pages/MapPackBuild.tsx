import {
  BASEMAP_IDS,
  BASEMAPS,
  CLUB_MAP_PACK_ON_PHONES,
  ClubApiRequestError,
  errorText,
  estimateClubPack,
  formatBytes,
  MAP_PACK_BUILD,
  MAP_PACK_LIMITS,
  requestFailedMessage,
  type BasemapId,
  type Polygon,
  type Property,
} from '@huntclub/shared';
import { Alert, AlertDescription, AlertTitle } from '@huntclub/ui/components/alert';
import { Button } from '@huntclub/ui/components/button';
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
import { CircleAlert, PackagePlus } from 'lucide-react';
import { useState } from 'react';
import type { ClubApi } from '../api/types';
import { BusyButton } from '../components/BusyButton';
import { ChoiceGroup } from '../components/ChoiceGroup';
import { FactList } from '../components/FactList';
import { formNote } from '../components/formText';
import { MAP_PACK_ICON } from '../components/pageIcons';
import { useBusyAction } from '../components/useBusyAction';

/** How long a build may take, in words ("15 minutes"). */
export const BUILD_MINUTES = `${Math.ceil(MAP_PACK_BUILD.timeoutSeconds / 60)} minutes`;

/** The header's button and the Dialog it opens. */
export const BUILD_MAP_PACK = 'Build map pack';

/** The Dialog's button that asks the cloud for the pack. */
export const START_BUILD = 'Start building';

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

type Estimate = ReturnType<typeof estimateClubPack>;

/** The smallest estimate when no basemap fits in one pack (the club service refuses it), else null. */
function tooBig(boundary: Polygon): Estimate | null {
  const estimates = BASEMAP_IDS.map((basemap) => estimateClubPack(boundary, { basemap }));
  return estimates.every((e) => e.overLimit !== null)
    ? estimates.reduce((a, b) => (b.tiles < a.tiles ? b : a))
    : null;
}

/** The smallest estimate when every property is too big for one pack, else null. */
export function allTooBig(properties: readonly Property[]): Estimate | null {
  const estimates = properties.map((p) => tooBig(p.boundary));
  return estimates.every((e) => e !== null)
    ? estimates.reduce((a, b) => (b.tiles < a.tiles ? b : a))
    : null;
}

/** A property too big for one pack, with the limits: said before asking the club service. */
export function TooBig(props: { estimate: Estimate }) {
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

interface BuildDialogProps {
  api: ClubApi;
  properties: readonly Property[];
  building: boolean;
  onStarted: () => void;
  onLapsed: () => void;
}

/** The Dialog's open state, the property and basemap picked, and the build request. */
function useBuildRequest(props: BuildDialogProps) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const property = props.properties.find((p) => p.id === picked) ?? props.properties[0]!;
  const [basemap, setBasemap] = useState<BasemapId>(BASEMAP_IDS[0]!);
  const { busy, failed, setFailed, run } = useBusyAction();
  /** A new choice: the last request's failure no longer stands. */
  const choose =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setFailed(null);
    };
  const build = () =>
    run(
      async () => {
        await props.api.requestMapPack(property.id, basemap);
        setOpen(false);
        props.onStarted();
      },
      (error) => {
        if (!(error instanceof ClubApiRequestError && error.code === 'club_inactive'))
          return requestError(error);
        setOpen(false);
        props.onLapsed();
        return null;
      },
    );
  const openChange = (next: boolean) => {
    setOpen(next);
    if (!next) setFailed(null);
  };
  return {
    open,
    openChange,
    property,
    pickProperty: choose(setPicked),
    basemap,
    pickBasemap: choose(setBasemap),
    busy,
    failed,
    build,
  };
}

/**
 * The build Dialog: the property (when the club has several), the basemap and its estimate (the
 * club service's own rule), then Start building.
 */
export function BuildDialog(props: BuildDialogProps) {
  const request = useBuildRequest(props);
  const estimate = estimateClubPack(request.property.boundary, { basemap: request.basemap });
  const blocked = props.building || allTooBig(props.properties) !== null;
  return (
    <Dialog open={request.open} onOpenChange={request.openChange}>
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
        <BuildChoices properties={props.properties} request={request} />
        {estimate.overLimit ? (
          <TooBig estimate={estimate} />
        ) : (
          <EstimateFacts estimate={estimate} />
        )}
        {request.failed ? <BuildFailed message={request.failed} /> : null}
        <p className={formNote}>Building takes a few minutes, up to {BUILD_MINUTES}.</p>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </DialogClose>
          <BusyButton
            busy={request.busy}
            busyLabel="Starting…"
            icon={<MAP_PACK_ICON aria-hidden />}
            disabled={estimate.overLimit !== null}
            onClick={() => void request.build()}
          >
            {START_BUILD}
          </BusyButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The property (when the club has several) and the basemap to build. */
function BuildChoices(props: {
  properties: readonly Property[];
  request: ReturnType<typeof useBuildRequest>;
}) {
  const { request } = props;
  return (
    <>
      {props.properties.length > 1 ? (
        <ChoiceGroup<string>
          label="Property"
          choices={props.properties.map((p) => ({ value: p.id, label: p.name }))}
          value={request.property.id}
          onChange={request.pickProperty}
        />
      ) : null}
      <ChoiceGroup<BasemapId>
        label="Basemap"
        choices={BASEMAP_IDS.map((id) => ({ value: id, label: BASEMAPS[id].label }))}
        value={request.basemap}
        onChange={request.pickBasemap}
      />
    </>
  );
}

/** Why the club service did not start the build. */
function BuildFailed(props: { message: string }) {
  return (
    <Alert variant="destructive" role="alert">
      <CircleAlert aria-hidden />
      <AlertDescription>{props.message}</AlertDescription>
    </Alert>
  );
}

/** What the pack would hold: its map tiles and download size. */
function EstimateFacts(props: { estimate: Estimate }) {
  return (
    <FactList
      label="Estimate"
      facts={[
        { label: 'Map tiles', value: `About ${props.estimate.tiles.toLocaleString('en-US')}` },
        { label: 'Download', value: `About ${formatBytes(props.estimate.bytes)}` },
      ]}
    />
  );
}
