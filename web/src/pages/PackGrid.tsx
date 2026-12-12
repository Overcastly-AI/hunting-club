import { mapPackMeta } from '@huntclub/design';
import { basemapBySource, formatBytes, type MapPack, type Property } from '@huntclub/shared';
import { Badge } from '@huntclub/ui/components/badge';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@huntclub/ui/components/card';
import { CircleCheck } from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { MAP_PACK_ICON } from '../components/pageIcons';
import { formatDate } from '../format';
import { BUILD_MAP_PACK } from './MapPackBuild';

/** What the empty list says: it points at the build control only when the page shows one. */
const EMPTY_PACKS_BODY = {
  canBuild: `Use ${BUILD_MAP_PACK} above. It takes a few minutes.`,
  needsLine: 'Add a property on the My club map first, then build one here.',
  needsPlan: 'Built packs show here once the club has a plan. Start one in Billing.',
} as const;

/** What stands between the club and a new pack, if anything (canBuild: nothing). */
export type PackBlocker = keyof typeof EMPTY_PACKS_BODY;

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

/** The club's packs, newest first, each a Card named by its property (or what comes first). */
export function PackGrid(props: {
  packs: readonly MapPack[];
  properties: readonly Property[];
  blocker: PackBlocker;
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
      {packs.map((p) => (
        <PackCard
          key={p.id}
          pack={p}
          name={packTitle(
            basemapBySource(p.source)?.label ?? p.source,
            several ? props.properties.find((x) => x.id === p.propertyId)?.name : undefined,
          )}
        />
      ))}
    </ul>
  );
}

/** One pack: its name and Badge, when (and how big), and why a build failed. */
function PackCard(props: { pack: MapPack; name: string }) {
  const { pack: p, name } = props;
  const { badge, when, size, reason } = { size: undefined, reason: undefined, ...packState(p) };
  return (
    <li data-slot="map-pack" className="contents">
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
}
