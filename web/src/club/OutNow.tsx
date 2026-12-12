import { DOWNLOAD_PATH } from '@huntclub/shared/app';
import { Button } from '@huntclub/ui/components/button';
import { cn } from '@huntclub/ui/lib/utils';
import { panelSection } from '../map/classes';
import { OUT_NOW_EMPTY } from './myClubCopy';
import { SectionHead } from './SectionHead';

/**
 * Who is out now: never known here (positions travel only over the mesh, and the web never
 * receives one), so one line says where to look, with a link to get the app.
 */
export function OutNow() {
  return (
    <section className={cn(panelSection, 'grid gap-1')} aria-labelledby="out-now">
      <SectionHead id="out-now" title="Out now" />
      <p className="m-0 truncate text-small text-muted-foreground">
        {OUT_NOW_EMPTY.line}{' '}
        <Button asChild variant="link" className="text-small">
          <a href={DOWNLOAD_PATH}>{OUT_NOW_EMPTY.link}</a>
        </Button>
      </p>
    </section>
  );
}
