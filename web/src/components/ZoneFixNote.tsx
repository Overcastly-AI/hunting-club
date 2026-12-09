// A zone saved before the zone rule that breaks it: kept as saved (never deleted) and flagged for
// the admin to redraw, on My club's list and in Stands and zones' table alike.
import { FIX_THIS_ZONE, zoneProblemWords, type ZoneFinding } from '@huntclub/shared';
import { cn } from '@huntclub/ui/lib/utils';
import { TriangleAlert } from 'lucide-react';

/**
 * Fix this zone as a small red label, then what is wrong in muted words under it (UI review
 * 2026-12-09: not a whole block of red). The words wrap under the zone's name, so a long reason
 * never widens the page (UI review 2026-12-08).
 */
export function ZoneFixNote(props: { finding: ZoneFinding; className?: string }) {
  return (
    <span
      data-slot="zone-fix"
      className={cn(
        'grid min-w-0 justify-items-start gap-0.5 whitespace-normal [overflow-wrap:anywhere]',
        props.className,
      )}
    >
      <span className="inline-flex items-center gap-1 text-small font-medium text-destructive [&_svg]:size-3.5 [&_svg]:shrink-0">
        <TriangleAlert aria-hidden />
        {FIX_THIS_ZONE}
      </span>
      <span className="text-body text-muted-foreground">{zoneProblemWords(props.finding)}</span>
    </span>
  );
}
