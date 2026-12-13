// The sample club's map beside the sign-in form, on a desktop: nobody is signed in, so it is a
// made-up club, captioned as a sample.
import { SAMPLE_PACK } from '@huntclub/shared/sample';
import { hudSurface } from '@huntclub/ui/lib/styles';
import { cn } from '@huntclub/ui/lib/utils';
import { Map as MapIcon } from 'lucide-react';
import { Suspense } from 'react';
import { SAMPLE_PLAN } from '../map/sampleProperty';
import { lazyPage } from '../shell/routes';

// The sample map beside the form loads after it (the map's code is the page's heaviest part); its
// frame shows the plain ground meanwhile.
const ClubMap = lazyPage(() => import('../map/ClubMap').then((m) => m.ClubMap));

/** The chip on the map beside the form: nobody is signed in, so it is a made-up club. */
export const SAMPLE_CAPTION = 'Sample club map';
/** Room the chip takes along the map's bottom edge (16 from the edge, 28 tall), kept clear of the property. */
const SAMPLE_CHIP_ROOM = 44;

export function SignInMap() {
  return (
    // The map's scale and credit line rides above the chip (16 from the edge, 28 tall: 44).
    <div className="relative m-2 hidden min-w-0 flex-1 overflow-hidden rounded-xl border border-border bg-background [--map-footer-lift:calc(var(--spacing)*11)] lg:block">
      <Suspense fallback={null}>
        <ClubMap
          className="absolute inset-0"
          backdrop
          {...SAMPLE_PLAN}
          compact
          // The sample's aerial, read as My club reads a club's pack; the plain ground until it loads.
          packs={[SAMPLE_PACK]}
          label={`${SAMPLE_CAPTION}: a property with two zones and three stands.`}
          insets={{ bottom: SAMPLE_CHIP_ROOM }}
        />
      </Suspense>
      <p
        aria-hidden="true"
        className={cn(
          'absolute bottom-4 left-4 m-0 flex h-7 items-center gap-1.5 rounded-full px-2.5 text-badge [&_svg]:size-3.5',
          hudSurface,
        )}
      >
        <MapIcon aria-hidden />
        {SAMPLE_CAPTION}
      </p>
    </div>
  );
}
