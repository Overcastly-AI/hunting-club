import type { PartyService } from '@huntclub/core';
import { useState } from 'react';

import { partyCopy } from './copy';

/**
 * Start a party on the radio (a fresh private channel, PartyService.create), for onboarding and
 * the Club tab. Radio only: no internet. `onError` hears the words to show, or null on a retry.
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
    } catch {
      onError(partyCopy.step.failed);
    } finally {
      setStarting(false);
    }
  };
  return { starting, start };
}
