import { RADIO_IS_FREE } from '@huntclub/shared';
import { cn } from '@huntclub/ui/lib/utils';
import { FEATURE_GROUPS, type FeatureGroup } from '../features';
import { SignUpBand } from '../forms/SignUpBand';
import { BETA_LIST_LEDE } from '../forms/WaitlistForm';
import { FEATURES_SIGN_UP } from '../signUps';
import type { Shot } from '../images';
import { Band, Cta, LinkButton, PageHead, Picture, SHOT_FRAME } from '../layout';
import { PAGE_PATHS } from '../routes';

/** A feature's picture: a real capture of the app or the club admin. */
function FeatureShot(props: { shot: Shot }) {
  const { shot } = props;
  return (
    <div className={cn(SHOT_FRAME, shot.phone && 'max-w-phone lg:w-full lg:justify-self-center')}>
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

/** Where the beta list form sits: halfway down, after this many feature groups (launch order S9). */
const SIGN_UP_AFTER = Math.ceil(FEATURE_GROUPS.length / 2);

export function Features() {
  return (
    <>
      <PageHead
        title="Offline hunting app features"
        lede={`${RADIO_IS_FREE} Clubs add the shared setup and admin tools.`}
      >
        <Cta to="beta" />
        <LinkButton
          link={{ label: 'Compare Free and Club', href: PAGE_PATHS.pricing }}
          variant="outline"
        />
      </PageHead>

      {FEATURE_GROUPS.slice(0, SIGN_UP_AFTER).map((group) => (
        <FeatureBand key={group.id} group={group} />
      ))}

      <SignUpBand {...FEATURES_SIGN_UP} source="features" lede={BETA_LIST_LEDE} />

      {FEATURE_GROUPS.slice(SIGN_UP_AFTER).map((group) => (
        <FeatureBand key={group.id} group={group} />
      ))}
    </>
  );
}

/** One group of features: what Free and Club get, beside its capture. */
function FeatureBand(props: { group: FeatureGroup }) {
  const { group } = props;
  return (
    <Band
      id={group.id}
      // A phone's capture takes the narrow column and its words the wide one; a browser's
      // the wide one. The words stay in view beside a tall capture.
      wrapClassName={cn(
        'grid items-start gap-8',
        group.shot &&
          (group.shot.phone
            ? 'lg:grid-cols-[7fr_5fr] lg:gap-16'
            : 'lg:grid-cols-[5fr_7fr] lg:gap-16'),
      )}
    >
      <div
        className={cn(
          'grid gap-4',
          group.shot ? 'lg:sticky lg:top-24 lg:max-w-measure' : 'max-w-prose',
        )}
      >
        <h2 className="text-page-title">{group.title}</h2>
        <Plans group={group} />
      </div>
      {group.shot && <FeatureShot shot={group.shot} />}
    </Band>
  );
}
