import { DOWNLOAD_PATH } from '@huntclub/shared/app';
import { buttonVariants } from '@huntclub/ui/components/button';
import { tapBox, tapFocusRing } from '@huntclub/ui/lib/styles';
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
      {/* 4 more above and below, taken back in margin, so the line's clip holds the whole tap. */}
      <p className="-my-1 truncate py-1 text-small text-muted-foreground">
        {OUT_NOW_EMPTY.line}{' '}
        {/* The 48 x 48 tap (tapBox, UI review 2026-12-18) around the link as drawn before. */}
        <a href={DOWNLOAD_PATH} className={cn(tapBox, '-my-1 align-middle')}>
          <span className={cn(buttonVariants({ variant: 'link' }), 'text-small', tapFocusRing)}>
            {OUT_NOW_EMPTY.link}
          </span>
        </a>
      </p>
    </section>
  );
}
