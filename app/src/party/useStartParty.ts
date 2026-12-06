import type { PartyService } from '@huntclub/core';
import { useState } from 'react';

import { startErrorText } from './joinError';

/**
 * Start a party on the radio (a fresh private channel, PartyService.create), for onboarding and
 * the Club tab. Radio only: no internet. `onError` hears the words to show, or null on a retry. In
 * a club whose Club QR code this phone hasn't scanned, the service refuses (the party would take
 * the club's place on the radio) and the words say to scan it.
 */
export function useStartParty(
  service: PartyService | null,
  onError: (text: string | null) => void,
) {
  const [starting, setStarting] = useState(false);
  const start = async () => {
    if (!service) return;
    setStarting(true);
    onError(null);
    try {
      await service.create();
    } catch (error) {
      onError(startErrorText(error));
    } finally {
      setStarting(false);
    }
  };
  return { starting, start };
}
