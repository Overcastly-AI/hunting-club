import { STAND_STATUS_LABELS } from '@huntclub/shared/enums';
import { Badge } from '@huntclub/ui/components/badge';
import { CircleCheck } from 'lucide-react';

/**
 * A stand's check-in status as a Badge (redesign spec 5: a tone badge carries an icon and a
 * word): Open in the success tone, Closed as the quiet outline.
 */
export function StandStatus(props: { active: boolean; className?: string }) {
  return props.active ? (
    <Badge variant="success" className={props.className}>
      <CircleCheck aria-hidden />
      {STAND_STATUS_LABELS.open}
    </Badge>
  ) : (
    <Badge variant="outline" className={props.className}>
      {STAND_STATUS_LABELS.closed}
    </Badge>
  );
}
