import { useState } from 'react';

import { Crosshair, MapPinned } from 'lucide-react-native';
import { LOCATION_POLICIES, type LocationPolicy } from '@huntclub/shared';

import {
  Alert,
  ListGroup,
  ListGroupBody,
  ListRow,
  ListRowIcon,
  RadioGroup,
  RadioGroupItem,
  Switch,
} from '../ui';
import { useClub } from './ClubProvider';
import { clubCopy } from './copy';
import { ResetClubKeySheet } from './ResetClubKeySheet';
import type { LocalClub } from './store';

const locationCopy = clubCopy.location;

/**
 * Location sharing: the club's policy (Exact location or Zone only). A signed-in admin picks it
 * (needs signal; Zone only waits until every member's app knows it); a member reads it. Under
 * Zone only, every hunter has their own Show my exact location (on this phone, works offline).
 * The one control, on the Club tab and in Edit club (ClubDetailsScreen).
 */
export function LocationSharing({ club, admin }: { club: LocalClub; admin: boolean }) {
  const { setShowExact } = useClub();
  const { policy, saving, problem, askReset, setAskReset, choose } = usePolicyChoice(club);
  return (
    <>
      <ListGroup title={locationCopy.title}>
        {admin ? (
          <PolicyPicker policy={policy} saving={saving} onChoose={(next) => void choose(next)} />
        ) : (
          <ListRow
            key="policy"
            leading={<ListRowIcon icon={club.locationPolicy === 'exact' ? Crosshair : MapPinned} />}
            title={locationCopy.labels[club.locationPolicy]}
            detail={`${locationCopy.hints[club.locationPolicy]} ${locationCopy.setByAdmin}`}
          />
        )}
        {club.locationPolicy === 'zone' ? (
          <ListRow
            key="showExact"
            title={locationCopy.showExact}
            detail={locationCopy.showExactHint}
            action={
              <Switch
                checked={club.showExact}
                onCheckedChange={(on) => void setShowExact(club.id, on)}
                accessibilityLabel={locationCopy.showExact}
              />
            }
          />
        ) : null}
      </ListGroup>
      {problem ? (
        <Alert variant="warning" live>
          {problem}
        </Alert>
      ) : null}
      {admin ? (
        <ResetClubKeySheet
          clubId={club.id}
          ask="zoneOnly"
          visible={askReset}
          onClose={() => setAskReset(false)}
        />
      ) : null}
    </>
  );
}

/**
 * An admin's choice of policy, saved to the club (needs signal). Just switched to Zone only, Reset
 * club key is recommended (askReset), so codes from before stop working.
 */
function usePolicyChoice(club: LocalClub) {
  const { setLocationPolicy } = useClub();
  const [saving, setSaving] = useState<LocationPolicy | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [askReset, setAskReset] = useState(false);
  const policy = saving ?? club.locationPolicy;
  const choose = async (next: LocationPolicy) => {
    if (next === club.locationPolicy || saving) return;
    setSaving(next);
    setProblem(null);
    try {
      const outcome = await setLocationPolicy(club.id, next);
      if (outcome.status === 'refused') setProblem(outcome.reason);
      if (outcome.status === 'offline') setProblem(locationCopy.offline);
      if (outcome.status === 'saved' && next === 'zone') setAskReset(true);
    } finally {
      setSaving(null);
    }
  };
  return { policy, saving, problem, askReset, setAskReset, choose };
}

/** The two policies as a radio group; the one being saved says so. */
function PolicyPicker({
  policy,
  saving,
  onChoose,
}: {
  policy: LocationPolicy;
  saving: LocationPolicy | null;
  onChoose: (next: LocationPolicy) => void;
}) {
  return (
    <ListGroupBody>
      <RadioGroup value={policy} onValueChange={onChoose}>
        {LOCATION_POLICIES.map((option) => (
          <RadioGroupItem
            key={option}
            value={option}
            icon={option === 'exact' ? Crosshair : MapPinned}
            label={locationCopy.labels[option]}
            detail={saving === option ? locationCopy.saving : locationCopy.hints[option]}
            disabled={saving !== null}
          />
        ))}
      </RadioGroup>
    </ListGroupBody>
  );
}
