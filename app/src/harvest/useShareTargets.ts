import { useContext } from 'react';

import type { Audience } from '../domain/audience';
import { PartyRadioContext } from '../party/PartyRadio';
import { usePartyView } from '../party/usePartyView';
import { shareTargets } from './form';
import type { HarvestRadio } from './HarvestRadio';

/**
 * Who a harvest can be shared with now (shareTargets), for Log a harvest and My harvests alike:
 * none without a radio to send it.
 */
export function useShareTargets(radio: HarvestRadio | null): readonly Audience[] {
  const party = usePartyView(useContext(PartyRadioContext));
  if (!radio) return [];
  return shareTargets({ audience: radio.audience, hasParty: party !== null });
}
