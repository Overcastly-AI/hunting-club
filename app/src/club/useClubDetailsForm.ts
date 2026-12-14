import {
  checkClubDetails,
  clubDetailsDraft,
  type ClubDetails,
  type ClubDetailsDraft,
  type ClubDetailsField,
} from '@huntclub/shared';
import { useState } from 'react';

import type { LocalClub } from './store';

/**
 * Edit club's form state: the draft from the club as kept, each field's problem from the shared
 * rules (checkClubDetails), and the save in flight or failed.
 */
export function useClubDetailsForm(
  club: LocalClub,
  onSave: (details: ClubDetails) => Promise<void>,
) {
  const [draft, setDraft] = useState<ClubDetailsDraft>(() =>
    clubDetailsDraft({
      name: club.name,
      region: club.region ?? '',
      overdueGraceMinutes: club.graceMinutes,
    }),
  );
  const [problems, setProblems] = useState<Partial<Record<ClubDetailsField, string>>>({});
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const edit = (field: ClubDetailsField) => (value: string) => {
    setDraft((d) => ({ ...d, [field]: value }));
    setFailed(false);
  };
  const save = async () => {
    const checked = checkClubDetails(draft);
    if (!checked.ok) {
      setProblems(checked.problems);
      return;
    }
    setProblems({});
    setBusy(true);
    try {
      await onSave(checked.details);
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };
  return { draft, problems, busy, failed, edit, save };
}
