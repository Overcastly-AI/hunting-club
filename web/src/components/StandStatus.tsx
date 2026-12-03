import { STAND_STATUS_LABELS } from '@huntclub/shared';
import { Badge } from '@huntclub/ui/components/badge';
import { CircleCheck } from 'lucide-react';

/**
 * A stand's check-in status as a Badge (redesign spec 5: a tone badge carries an icon and a
 * word): Open in the success tone, Closed as the quiet outline.
 */
export function StandStatus(props: { active: boolean }) {
  return props.active ? (
    <Badge variant="success">
      <CircleCheck aria-hidden />
      {STAND_STATUS_LABELS.open}
    </Badge>
  ) : (
    <Badge variant="outline">{STAND_STATUS_LABELS.closed}</Badge>
  );
}
