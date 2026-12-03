import { APP_NAME } from '@huntclub/shared';
import { cn } from '@huntclub/ui/lib/utils';
import { FEATURE_GROUPS, type FeatureGroup } from '../features';
import { Band, LinkButton, PageHead, Picture, SHOT_FRAME, ShotPlaceholder } from '../layout';
import { GET_THE_APP, PAGE_PATHS } from '../routes';

/** A feature's picture: the real capture, or a labelled frame where one is still to come. */
function FeatureShot(props: { shot: FeatureGroup['shot'] }) {
  const { shot } = props;
  if ('comingSoon' in shot) return <ShotPlaceholder label={shot.comingSoon} aspect={shot.aspect} />;
  const phone = shot.height > shot.width;
  return (
    <div className={cn(SHOT_FRAME, phone && 'max-w-sm')}>
      <Picture shot={shot} className="h-auto w-full" />
    </div>
  );
}

/** What Free and Club each get, as a definition list. */
function Plans(props: { group: FeatureGroup }) {
  const { group } = props;
  const rows = [
    ...(group.free ? [{ plan: 'Free', text: group.free }] : []),
    ...(group.club ? [{ plan: group.free ? 'Club adds' : 'Club', text: group.club }] : []),
  ];
  return (
    <dl className="grid gap-4">
      {rows.map((row) => (
        <div key={row.plan} className="grid gap-1">
          <dt className="text-label text-muted-foreground">{row.plan}</dt>
          <dd>{row.text}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Features() {
  return (
    <>
      <PageHead
        title={`What ${APP_NAME} does`}
        lede="Everything that works over the radio is free, always. Clubs add the shared setup and admin tools."
      >
        <LinkButton link={GET_THE_APP} />
        <LinkButton
          link={{ label: 'Compare Free and Club', href: PAGE_PATHS.pricing }}
          variant="outline"
        />
      </PageHead>

      {FEATURE_GROUPS.map((group) => (
        <Band
          key={group.id}
          id={group.id}
          wrapClassName="grid items-start gap-8 lg:grid-cols-[5fr_7fr] lg:gap-16"
        >
          <div className="grid gap-4">
            <h2 className="text-page-title">{group.title}</h2>
            <Plans group={group} />
          </div>
          <FeatureShot shot={group.shot} />
        </Band>
      ))}
    </>
  );
}
