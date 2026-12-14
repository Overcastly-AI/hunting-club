import {
  type Club,
  CLUB_SETTINGS,
  ClubApiRequestError,
  clubLocationPolicy,
  isActiveMembership,
  LOCATION_POLICIES,
  LOCATION_POLICY_HINTS,
  LOCATION_POLICY_LABELS,
  LOCATION_POLICY_SET_BY_ADMIN,
  LOCATION_SHARING_TITLE,
  type LocationPolicy,
  type Member,
  membersBehindForZoneOnly,
  requestFailedMessage,
  ZONE_ONLY_REFUSED,
  ZONE_ONLY_WAITING_TITLE,
  zoneOnlyWaitsFor,
} from '@huntclub/shared';
import { Alert, AlertDescription, AlertTitle } from '@huntclub/ui/components/alert';
import { Crosshair, Info, MapPinned, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import type { ClubApi } from '../api/types';
import { ChoiceGroup } from '../components/ChoiceGroup';
import { FormError } from '../components/FormError';
import { ResetClubKeyDialog } from '../components/ResetClubKeyDialog';
import { useToast } from '../components/Toasts';
import { useBusyAction } from '../components/useBusyAction';
import { useSignedInUser } from '../signedInUser';
import { SettingsCard } from './settingsCard';

const POLICY_ICONS: Record<LocationPolicy, LucideIcon> = { exact: Crosshair, zone: MapPinned };

interface LocationSharingProps {
  api: ClubApi;
  club: Club;
  members: readonly Member[];
  admin: boolean;
  /** The club as the policy's save left it: shown at once (and the club loads again). */
  onSaved: (club: Club) => void;
}

/**
 * Who Zone only still waits for, in words, or null when every active member's app knows it. The
 * admin reading it is "you", not their own name among the others.
 */
function zoneOnlyWait(members: readonly Member[], myUserId: string | undefined): string | null {
  const now = new Date();
  const behind = membersBehindForZoneOnly(members.filter((m) => isActiveMembership(m, now)));
  if (behind.length === 0) return null;
  const others = behind.filter((m) => m.userId !== myUserId);
  return zoneOnlyWaitsFor(
    others.map((m) => m.displayName),
    others.length < behind.length,
  );
}

/**
 * The club's policy as saved, and the admin's choice of it (Zone only waits for members' apps).
 * Read from the club each render, never kept apart from it: what another admin set shows once the
 * club loads again, and a save shows through the club it returns (onSaved).
 */
function useLocationPolicy(props: LocationSharingProps) {
  const policy = clubLocationPolicy(props.club);
  const myUserId = useSignedInUser()?.userId;
  const { busy, failed, setFailed, run } = useBusyAction();
  // Zone only waits for members' apps: not a failure, so said as information, never in red (UI
  // review 2026-12-08), naming who needs to open the latest app.
  const [waiting, setWaiting] = useState<string | null>(null);
  // Just switched to Zone only: Reset club key is recommended, so codes from before stop working.
  const [askReset, setAskReset] = useState(false);
  const toast = useToast();
  const choose = async (next: LocationPolicy) => {
    if (next === policy || busy) return;
    setFailed(null);
    setWaiting(null);
    const wait = next === 'zone' ? zoneOnlyWait(props.members, myUserId) : null;
    if (wait) {
      setWaiting(wait);
      return;
    }
    await run(
      async () => {
        const club = await props.api.updateClub({ locationPolicy: next });
        props.onSaved(club);
        const saved = clubLocationPolicy(club);
        const title = CLUB_SETTINGS.locationSharing.saved(LOCATION_POLICY_LABELS[saved]);
        toast({ tone: 'success', title });
        if (saved === 'zone') setAskReset(true);
      },
      (error) => {
        // The club API's own refusal of Zone only (members' apps behind) is the same wait.
        if (!(error instanceof ClubApiRequestError && error.code === 'conflict'))
          return requestFailedMessage(CLUB_SETTINGS.locationSharing.failed, error);
        setWaiting(ZONE_ONLY_REFUSED);
        return null;
      },
    );
  };
  return { policy, failed, waiting, askReset, setAskReset, choose };
}

/**
 * Location sharing (Milestone 17): the club's policy, Exact location or Zone only. Admins pick it;
 * Zone only waits until every active member's app knows it (named here from the roster; the
 * club API refuses it too). Members read it. Hunters' own Show my exact location is on their phone.
 */
export function LocationSharing(props: LocationSharingProps) {
  const { policy, failed, waiting, askReset, setAskReset, choose } = useLocationPolicy(props);
  return (
    <SettingsCard
      title={LOCATION_SHARING_TITLE}
      {...(props.admin ? { description: CLUB_SETTINGS.locationSharing.savesAtOnce } : {})}
    >
      {props.admin ? (
        <ChoiceGroup
          label="What the club sees of a checked-in hunter"
          value={policy}
          onChange={(next) => void choose(next)}
          choices={LOCATION_POLICIES.map((value) => ({
            value,
            label: LOCATION_POLICY_LABELS[value],
            icon: POLICY_ICONS[value],
            hint: LOCATION_POLICY_HINTS[value],
          }))}
        />
      ) : (
        <p className="m-0">
          {LOCATION_POLICY_LABELS[policy]}.{' '}
          <span className="text-muted-foreground">
            {LOCATION_POLICY_HINTS[policy]} {LOCATION_POLICY_SET_BY_ADMIN}
          </span>
        </p>
      )}
      {waiting ? (
        <Alert>
          <Info aria-hidden />
          <AlertTitle>{ZONE_ONLY_WAITING_TITLE}</AlertTitle>
          <AlertDescription className="text-muted-foreground">{waiting}</AlertDescription>
        </Alert>
      ) : null}
      <FormError>{failed}</FormError>
      {props.admin ? (
        <ResetClubKeyDialog
          api={props.api}
          ask="zoneOnly"
          open={askReset}
          onOpenChange={setAskReset}
        />
      ) : null}
    </SettingsCard>
  );
}
