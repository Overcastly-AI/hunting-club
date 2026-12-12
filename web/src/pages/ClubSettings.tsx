import {
  CLUB_NAME_MAX,
  CLUB_SETTINGS,
  checkClubDetails,
  clubDetailsDraft,
  ClubApiRequestError,
  clubLocationPolicy,
  formatAcres,
  isActiveMembership,
  LOCATION_POLICIES,
  LOCATION_POLICY_HINTS,
  LOCATION_POLICY_LABELS,
  LOCATION_POLICY_SET_BY_ADMIN,
  LOCATION_SHARING_TITLE,
  membersBehindForZoneOnly,
  NO_CONNECTION,
  pluralize,
  RESET_CLUB_KEY,
  zoneOnlyWaitsFor,
  ZONE_ONLY_WAITING_TITLE,
  type Club,
  type ClubDetailsDraft,
  type ClubDetailsField,
  type LocationPolicy,
  type Member,
  type Subscription,
} from '@huntclub/shared';
import { Alert, AlertDescription, AlertTitle } from '@huntclub/ui/components/alert';
import { Button } from '@huntclub/ui/components/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@huntclub/ui/components/card';
import { Input } from '@huntclub/ui/components/input';
import { cn } from '@huntclub/ui/lib/utils';
import {
  ChevronRight,
  Crosshair,
  Info,
  KeyRound,
  MapPinned,
  PenLine,
  QrCode,
  Sunset,
  type LucideIcon,
} from 'lucide-react';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import type { ClubApi } from '../api/types';
import { clubStatus, subscriptionLabel } from '../billingStatus';
import { BusyButton } from '../components/BusyButton';
import { ChoiceGroup } from '../components/ChoiceGroup';
import { formActions, formError, formNote } from '../components/formText';
import { LabelledField, useFirstInvalidFocus } from '../components/LabelledField';
import { Loadable } from '../components/Loadable';
import { Page } from '../components/Page';
import { ResetClubKeyDialog } from '../components/ResetClubKeyDialog';
import { StatusBadge } from '../components/StatusBadge';
import { useToast } from '../components/Toasts';
import { isOffline, useAsync } from '../components/useAsync';
import { editOnMyClub } from '../map/editIntent';
import { SETTINGS_COLUMN } from '../shell/layout';
import { listRow } from '../shell/listRow';
import { pageHref } from '../shell/routes';
import { useReloadShell } from '../shell/shellClub';
import { useMyMembership, useSignedInUser } from '../signedInUser';

/** What the page reads besides the club; a list that failed to load is undefined. */
interface SettingsDetails {
  members?: readonly Member[];
  subscription?: Subscription | null;
}

/** One failed list must not blank the page: it reads as "not loaded" (undefined). */
const settle = <T,>(load: Promise<T>) => load.catch(() => undefined);

/** "2 members, 1 admin": the roster at a glance. */
export const rosterSummary = (members: readonly Member[]) =>
  `${pluralize(members.length, 'member')}, ${pluralize(
    members.filter((m) => m.role === 'admin').length,
    'admin',
  )}`;

/**
 * Club settings (UI Director, 2026-12-11): everything about the club itself in one column, so an
 * admin finds it from the sidebar, the club switcher, My club's Edit club or the phone's More
 * sheet. Its details (name, radio region, overdue alert), the property line (edited on the map),
 * Location sharing, Club QR codes, the roster and plan at a glance, and Reset club key in its own
 * danger zone at the bottom.
 */
export function ClubSettings(props: { api: ClubApi }) {
  const club = useAsync(() => props.api.getClub(), [props.api], { cache: 'club' });
  const details = useAsync(
    async (): Promise<SettingsDetails> => {
      const [members, subscription] = await Promise.all([
        settle(props.api.listMembers()),
        settle(props.api.getSubscription()),
      ]);
      return { members, subscription };
    },
    [props.api],
    { keepLastOn: isOffline },
  );
  const loaded = details.status === 'ready' ? details.value : {};
  const me = useMyMembership(loaded.members);
  const reloadShell = useReloadShell();
  return (
    <Page title={CLUB_SETTINGS.title}>
      <Loadable state={club} skeleton="settings">
        {(value) =>
          value ? (
            <SettingsColumn
              api={props.api}
              club={value}
              details={loaded}
              // Until the roster loads, the page is the admin's (only admins reach the web admin's
              // club); a member who opens it reads it.
              admin={me ? me.role === 'admin' : true}
              onSaved={(saved) => {
                club.change(() => saved);
                reloadShell(); // the switcher and the breadcrumb name the club
              }}
            />
          ) : null
        }
      </Loadable>
    </Page>
  );
}

function SettingsColumn(props: {
  api: ClubApi;
  club: Club;
  details: SettingsDetails;
  admin: boolean;
  onSaved: (club: Club) => void;
}) {
  const { club, details, admin } = props;
  const status = details.subscription === undefined ? undefined : clubStatus(details.subscription);
  return (
    <div className={SETTINGS_COLUMN}>
      <ClubDetailsCard api={props.api} club={club} admin={admin} onSaved={props.onSaved} />
      <SettingsCard title={CLUB_SETTINGS.propertyLine.title}>
        <p className="m-0 text-body tabular-nums">
          {club.acreage === undefined ? CLUB_SETTINGS.propertyLine.none : formatAcres(club.acreage)}
        </p>
        {admin ? (
          <Button
            variant="outline"
            className="justify-self-start"
            onClick={() => editOnMyClub({ kind: 'property', id: null })}
          >
            <PenLine aria-hidden />
            {CLUB_SETTINGS.propertyLine.edit}
          </Button>
        ) : null}
      </SettingsCard>
      <LocationSharing api={props.api} club={club} members={details.members ?? []} admin={admin} />
      {admin ? <ClubCodes /> : null}
      {details.members ? (
        <SettingsCard title={CLUB_SETTINGS.members.title}>
          <LinkRow
            href={pageHref('roster')}
            label={rosterSummary(details.members)}
            spoken={CLUB_SETTINGS.members.open}
          />
        </SettingsCard>
      ) : null}
      {details.subscription !== undefined ? (
        <SettingsCard title={CLUB_SETTINGS.plan.title}>
          <LinkRow
            href={pageHref('billing')}
            label={
              status ? (
                <StatusBadge status={status} />
              ) : (
                subscriptionLabel(details.subscription ?? null)
              )
            }
            spoken={CLUB_SETTINGS.plan.open}
          />
        </SettingsCard>
      ) : null}
      {admin ? <ResetClubKey api={props.api} /> : null}
    </div>
  );
}

/** A settings section: a Card named by its h2 (and, in the danger zone, edged in destructive). */
function SettingsCard(props: {
  title: string;
  description?: string;
  danger?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <Card className={cn(props.danger && 'border-destructive')}>
        <CardHeader>
          <CardTitle id={id} role="heading" aria-level={2}>
            {props.title}
          </CardTitle>
          {props.description ? <CardDescription>{props.description}</CardDescription> : null}
        </CardHeader>
        <CardContent className="grid gap-3">{props.children}</CardContent>
      </Card>
    </section>
  );
}

/** A row to another page: what it holds, then a chevron; its name says where it goes. */
function LinkRow(props: { href: string; label: ReactNode; spoken: string }) {
  return (
    <a className={cn(listRow, '-mx-2 w-[calc(100%+1rem)]')} href={props.href}>
      <span className="flex-1 tabular-nums">{props.label}</span>
      <span className="sr-only">. {props.spoken}</span>
      <ChevronRight aria-hidden />
    </a>
  );
}

/**
 * The club's name, radio region and overdue alert, saved together. The same inline checks as
 * Create club (the shared club rules, checkClubDetails); the first refused field takes focus.
 */
function ClubDetailsCard(props: {
  api: ClubApi;
  club: Club;
  admin: boolean;
  onSaved: (club: Club) => void;
}) {
  const words = CLUB_SETTINGS.details;
  const toast = useToast();
  const [draft, setDraft] = useState<ClubDetailsDraft>(() => clubDetailsDraft(props.club));
  const [invalid, setInvalid] = useState<Partial<Record<ClubDetailsField, string>>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { ref: form, focusFirstInvalid } = useFirstInvalidFocus();
  /** A field changed: the last save's failure no longer stands. */
  const edit = (field: ClubDetailsField) => (value: string) => {
    setDraft((d) => ({ ...d, [field]: value }));
    setError(null);
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const checked = checkClubDetails(draft);
    if (!checked.ok) {
      setInvalid(checked.problems);
      focusFirstInvalid();
      return;
    }
    setInvalid({});
    setBusy(true);
    try {
      const saved = await props.api.updateClub(checked.details);
      setDraft(clubDetailsDraft(saved));
      props.onSaved(saved);
      toast({ tone: 'success', title: words.saved });
    } catch (e) {
      setError(isOffline(e) ? NO_CONNECTION : words.failed);
    } finally {
      setBusy(false);
    }
  };
  const disabled = !props.admin;
  return (
    <SettingsCard title={words.title}>
      <form ref={form} className="grid gap-4" onSubmit={(e) => void submit(e)} noValidate>
        <LabelledField label={words.name} error={invalid.name}>
          {(a11y) => (
            <Input
              {...a11y}
              required
              disabled={disabled}
              maxLength={CLUB_NAME_MAX}
              value={draft.name}
              onChange={(e) => edit('name')(e.target.value)}
            />
          )}
        </LabelledField>
        <LabelledField label={words.region} hint={words.regionHint} error={invalid.region}>
          {(a11y) => (
            <Input
              {...a11y}
              required
              disabled={disabled}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              wrapperClassName="max-w-40"
              value={draft.region}
              onChange={(e) => edit('region')(e.target.value)}
            />
          )}
        </LabelledField>
        <LabelledField
          label={words.overdue}
          hint={words.overdueHint}
          error={invalid.overdueGraceMinutes}
        >
          {(a11y) => (
            // Read as the rule it sets: "Sunset + 30 min".
            <span className="flex items-center gap-2 text-body">
              <Sunset aria-hidden className="size-icon shrink-0 text-muted-foreground" />
              <span aria-hidden className="whitespace-nowrap">
                {words.overdueBefore}
              </span>
              <Input
                {...a11y}
                required
                disabled={disabled}
                inputMode="numeric"
                wrapperClassName="w-20 shrink-0"
                className="text-right tabular-nums"
                value={draft.overdueGraceMinutes}
                onChange={(e) => edit('overdueGraceMinutes')(e.target.value)}
              />
              <span aria-hidden>{words.overdueAfter}</span>
            </span>
          )}
        </LabelledField>
        {props.admin ? (
          <div className={formActions}>
            <BusyButton type="submit" busy={busy} busyLabel={words.saving}>
              {words.save}
            </BusyButton>
          </div>
        ) : null}
        {error ? (
          <p className={formError} role="alert">
            {error}
          </p>
        ) : null}
      </form>
    </SettingsCard>
  );
}

const POLICY_ICONS: Record<LocationPolicy, LucideIcon> = { exact: Crosshair, zone: MapPinned };

/**
 * Location sharing (Milestone 17): the club's policy, Exact location or Zone only. Admins pick it;
 * Zone only waits until every active member's app knows it (named here from the roster; the
 * club API refuses it too). Members read it. Hunters' own Show my exact location is on their phone.
 */
function LocationSharing(props: {
  api: ClubApi;
  club: Club;
  members: readonly Member[];
  admin: boolean;
}) {
  const [policy, setPolicy] = useState(() => clubLocationPolicy(props.club));
  const myUserId = useSignedInUser()?.userId;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Zone only waits for members' apps: not a failure, so said as information, never in red (UI
  // review 2026-12-08), naming who needs to open the latest app.
  const [waiting, setWaiting] = useState<string | null>(null);
  // Just switched to Zone only: Reset club key is recommended, so codes from before stop working.
  const [askReset, setAskReset] = useState(false);
  const choose = async (next: LocationPolicy) => {
    if (next === policy || busy) return;
    setError(null);
    setWaiting(null);
    if (next === 'zone') {
      const now = new Date();
      const behind = membersBehindForZoneOnly(
        props.members.filter((m) => isActiveMembership(m, now)),
      );
      if (behind.length > 0) {
        // The admin reading this is "you", not their own name among the others.
        const others = behind.filter((m) => m.userId !== myUserId);
        setWaiting(
          zoneOnlyWaitsFor(
            others.map((m) => m.displayName),
            others.length < behind.length,
          ),
        );
        return;
      }
    }
    setBusy(true);
    try {
      const saved = clubLocationPolicy(await props.api.updateClub({ locationPolicy: next }));
      setPolicy(saved);
      if (saved === 'zone') setAskReset(true);
    } catch (e) {
      // The club API's own refusal of Zone only (members' apps behind) is the same wait.
      if (e instanceof ClubApiRequestError && e.code === 'conflict') setWaiting(e.message);
      else setError(isOffline(e) ? NO_CONNECTION : 'Could not change location sharing. Try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <SettingsCard title={LOCATION_SHARING_TITLE}>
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
      {error ? (
        <p className={formError} role="alert">
          {error}
        </p>
      ) : null}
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

/** Club QR codes (admins): made, shown and printed on the Roster. */
function ClubCodes() {
  return (
    <SettingsCard title={RESET_CLUB_KEY.section}>
      <p className={formNote}>{CLUB_SETTINGS.qrCodes.line}</p>
      <Button asChild variant="outline" className="justify-self-start">
        <a href={pageHref('roster')}>
          <QrCode aria-hidden />
          {CLUB_SETTINGS.qrCodes.open}
        </a>
      </Button>
    </SettingsCard>
  );
}

/**
 * Reset club key (admins), in its own danger zone at the bottom: every Club QR code made before
 * it stops working (members scan the new one). Asked with what it means first (ResetClubKeyDialog).
 */
function ResetClubKey(props: { api: ClubApi }) {
  const [open, setOpen] = useState(false);
  return (
    <SettingsCard title={CLUB_SETTINGS.dangerZone} danger>
      <p className={formNote}>{RESET_CLUB_KEY.hint}</p>
      <Button variant="destructive" className="justify-self-start" onClick={() => setOpen(true)}>
        <KeyRound aria-hidden />
        {RESET_CLUB_KEY.action}
      </Button>
      <ResetClubKeyDialog api={props.api} ask="reset" open={open} onOpenChange={setOpen} />
    </SettingsCard>
  );
}
