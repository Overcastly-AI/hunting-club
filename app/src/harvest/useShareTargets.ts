import { hasClubFeatures } from '@huntclub/shared';
import { useContext } from 'react';

import { useClubEntitlement } from '../club/entitlement';
import type { Audience } from '../domain/audience';
import { useNow } from '../hooks/useNow';
import { PartyRadioContext } from '../party/PartyRadio';
import { usePartyView } from '../party/usePartyView';
import { shareTargets } from './form';
import type { HarvestRadio } from './HarvestRadio';

/** How often the club plan is checked again while a share choice is shown. */
const PLAN_CHECK_MS = 60_000;

/**
 * Who a harvest can be shared with now (shareTargets), for Log a harvest and My harvests alike:
 * none without a radio to send it.
 */
export function useShareTargets(radio: HarvestRadio | null): readonly Audience[] {
  const party = usePartyView(useContext(PartyRadioContext));
  const entitlement = useClubEntitlement();
  const now = useNow(PLAN_CHECK_MS);
  if (!radio) return [];
  return shareTargets({
    audience: radio.audience,
    hasParty: party !== null,
    clubPlanOn: hasClubFeatures(entitlement, now),
  });
}
