import { type Club, CLUB_SETTINGS, localTimeZone, requestFailedMessage } from '@huntclub/shared';
import {
  NativeSelect,
  NativeSelectOptGroup,
  NativeSelectOption,
} from '@huntclub/ui/components/native-select';
import type { ClubApi } from '../api/types';
import { FormError } from '../components/FormError';
import { LabelledField } from '../components/LabelledField';
import { useToast } from '../components/Toasts';
import { useBusyAction } from '../components/useBusyAction';
import { SettingsCard } from './settingsCard';
import { timeZoneGroups, timeZoneLabel } from './timeZones';

const words = CLUB_SETTINGS.timeZone;

interface ClubTimeZoneProps {
  api: ClubApi;
  club: Club;
  admin: boolean;
  /** The club as the save left it: shown at once (and the club loads again). */
  onSaved: (club: Club) => void;
}

/** The zone an admin picks, saved the moment it is picked (as Location sharing is). */
function useTimeZoneSave(props: ClubTimeZoneProps) {
  const { busy, failed, run } = useBusyAction();
  const toast = useToast();
  const choose = async (timeZone: string) => {
    if (!timeZone || timeZone === props.club.timeZone || busy) return;
    await run(
      async () => {
        const club = await props.api.updateClub({ timeZone });
        props.onSaved(club);
        toast({ tone: 'success', title: words.saved(timeZoneLabel(club.timeZone ?? timeZone)) });
      },
      (error) => requestFailedMessage(words.failed, error),
    );
  };
  return { busy, failed, choose };
}

/**
 * The club's time zone: the clock its harvest days, seasons and weekly counts follow on the web,
 * wherever the admin is (clubTimeZone). Admins pick it; members read it. A club saved before
 * club time zones has none until an admin picks one: its days follow the reader's own zone.
 */
export function ClubTimeZone(props: ClubTimeZoneProps) {
  const { busy, failed, choose } = useTimeZoneSave(props);
  const saved = props.club.timeZone;
  // What it does, and for a club without one yet, whose clock its days follow until then.
  const hint = saved ? words.hint : `${words.hint} ${words.notSet(timeZoneLabel(localTimeZone()))}`;
  return (
    <SettingsCard
      title={words.title}
      {...(props.admin ? { description: CLUB_SETTINGS.savesAtOnce } : {})}
    >
      {props.admin ? (
        // The card's title names it on screen ("Time zone"); the label, for screen readers only,
        // names the field without saying it twice (UI review 2026-12-17).
        <LabelledField label={words.label} labelHidden hint={hint}>
          {(a11y) => (
            <NativeSelect
              {...a11y}
              wrapperClassName="max-w-phone"
              value={saved ?? ''}
              disabled={busy}
              onChange={(e) => void choose(e.target.value)}
            >
              {saved ? null : <NativeSelectOption value="">{words.label}</NativeSelectOption>}
              {timeZoneGroups(saved).map((group) => (
                <NativeSelectOptGroup key={group.region} label={group.region}>
                  {group.zones.map((z) => (
                    <NativeSelectOption key={z.zone} value={z.zone}>
                      {z.label}
                    </NativeSelectOption>
                  ))}
                </NativeSelectOptGroup>
              ))}
            </NativeSelect>
          )}
        </LabelledField>
      ) : (
        <p className="m-0">
          {saved ? `${timeZoneLabel(saved)}. ` : null}
          <span className="text-muted-foreground">{hint}</span>
        </p>
      )}
      <FormError>{failed}</FormError>
    </SettingsCard>
  );
}
