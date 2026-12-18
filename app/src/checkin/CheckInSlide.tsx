import { SlideToConfirm } from '../components/SlideToConfirm';
import { haptic } from '../feedback/haptics';
import { radioCopy } from '../radio/copy';
import { NeedsRadio } from '../radio/ui/NeedsRadio';
import type { useCheckInActions } from './CheckInRadio';
import { SLIDE_TO_CHECK_OUT } from './CheckOutSheet';
import { CHANGE_MODE } from './modes';
import type { DraftResult } from './placement';

/**
 * "Slide to check in at Oak Ridge" once a place is picked, else "Slide to check in";
 * "Slide to change mode" while checked in.
 */
export function slideLabel(changing: boolean, place: string | null): string {
  if (changing) return `Slide to ${CHANGE_MODE.toLowerCase()}`;
  return place ? `Slide to check in at ${place}` : 'Slide to check in';
}

type CheckInActions = ReturnType<typeof useCheckInActions>;

type Props = {
  hasRadio: boolean;
  /** Checked in now (a check-in slide changes mode). */
  changing: boolean;
  /** Check in (or change mode) rather than Check out: not checked in, or a new place picked. */
  offerCheckIn: boolean;
  result: DraftResult;
  pickedName: string | undefined;
  /** Why the slide waits (none: ready); said under it unless it is the stand list's hint. */
  missing: string | undefined;
  standHint: string | undefined;
  checkIn: CheckInActions['checkIn'];
  checkOut: CheckInActions['checkOut'];
  onCheckedIn: (() => void) | undefined;
};

/**
 * Check In's one slide: check in, change mode or check out. No radio: the way to pair one stands
 * in for the slide.
 */
export function CheckInSlide(p: Props) {
  // Keyed apart, so a finished slide never carries over to the other action.
  if (!p.hasRadio) return <NeedsRadio reason={radioCopy.needsRadio.checkIn} />;
  if (p.offerCheckIn) {
    return (
      <SlideToConfirm
        key="checkIn"
        label={slideLabel(p.changing, p.pickedName ?? null)}
        onConfirm={() => {
          if (!p.result.ok) return;
          p.checkIn(p.result.placement);
          // Slid to confirm: a success the gloved hand feels.
          haptic('checkedIn');
          if (!p.changing) p.onCheckedIn?.();
        }}
        disabled={!!p.missing}
        disabledReason={p.missing === p.standHint ? undefined : p.missing}
      />
    );
  }
  return (
    <SlideToConfirm key="checkOut" label={SLIDE_TO_CHECK_OUT} onConfirm={() => void p.checkOut()} />
  );
}
