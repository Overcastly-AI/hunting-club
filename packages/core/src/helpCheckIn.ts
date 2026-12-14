/** Where our Ask for a Hand says we are checked in (help.ts). */
import type { HelpRequest } from '@huntclub/mesh';
import type { CheckInController } from './checkIn';
import { zoneWhereFields } from './placement';

/** Where a HelpRequest says we are checked in (mode, stand or zone), when checked in. */
export function helpCheckInFields(
  checkIns: CheckInController | undefined,
): Pick<HelpRequest, 'mode' | 'standId' | 'zoneId' | 'propertyId'> {
  const open = checkIns?.current;
  if (!open) return {};
  // Sharing zone only: the zone our club knows, beside the exact pin (the override).
  if (checkIns?.share === 'zone')
    return { mode: open.placement.mode, ...zoneWhereFields(open.where) };
  const p = open.placement;
  return {
    mode: p.mode,
    ...('standId' in p && p.standId ? { standId: p.standId } : {}),
    ...('zoneId' in p && p.zoneId ? { zoneId: p.zoneId } : {}),
  };
}
