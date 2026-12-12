import {
  ADMIN_PAGES,
  checkClubDetails,
  type Club,
  CLUB_NAME_MAX,
  CLUB_SETTINGS,
  ClubApiRequestError,
  clubDetailsDraft,
  type ClubDetailsDraft,
  type ClubDetailsField,
  clubLocationPolicy,
  DELETE_CLUB,
  formatAcres,
  isActiveMembership,
  LEAVE_CLUB,
  leaveClubBlock,
  LOCATION_POLICIES,
  LOCATION_POLICY_HINTS,
  LOCATION_POLICY_LABELS,
  LOCATION_POLICY_SET_BY_ADMIN,
  LOCATION_SHARING_TITLE,
  type LocationPolicy,
  LORA_REGIONS,
  loraRegion,
  loraRegionLabel,
  type Member,
  membersBehindForZoneOnly,
  planKeepsClub,
  pluralize,
  propertyRegion,
  requestFailedMessage,
  RESET_CLUB_KEY,
  type Subscription,
  ZONE_ONLY_REFUSED,
  ZONE_ONLY_WAITING_TITLE,
  zoneOnlyWaitsFor,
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
import { NativeSelect, NativeSelectOption } from '@huntclub/ui/components/native-select';
import { cn } from '@huntclub/ui/lib/utils';
import {
  ChevronRight,
  CreditCard,
  Crosshair,
  DoorOpen,
  Info,
  KeyRound,
  MapPinned,
  PenLine,
  QrCode,
  Sunset,
  Trash2,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import type { ClubApi } from '../api/types';
import { clubStatus, subscriptionLabel } from '../billingStatus';
import { BusyButton } from '../components/BusyButton';
import { ChoiceGroup } from '../components/ChoiceGroup';
import { CopyField } from '../components/CopyField';
import { formActions, formError, formNote } from '../components/formText';
import { LabelledField, useFirstInvalidFocus } from '../components/LabelledField';
import { Loadable } from '../components/Loadable';
import { Page } from '../components/Page';
import { ResetClubKeyDialog } from '../components/ResetClubKeyDialog';
import { StatusBadge } from '../components/StatusBadge';
import { ClubInvite } from '../components/ClubInvite';
import { DeleteClubDialog, LeaveClubDialog } from '../components/ClubEndDialogs';
import { clearQueryCache, QUERIES } from '../components/queryCache';
import { useToast } from '../components/Toasts';
import { isOffline, useAsync } from '../components/useAsync';
import { editOnMyClub } from '../map/editIntent';
import { SETTINGS_COLUMN } from '../shell/layout';
import { listRow } from '../shell/listRow';
import { HOME_PATH, pageHref } from '../shell/routes';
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
 * Location sharing, Club QR codes, the roster and plan at a glance with the Club ID for support
 * (admins), and the danger zone at the
 * bottom: Reset club key, Leave club and Delete club.
 */
export function ClubSettings(props: { api: ClubApi }) {
  const club = useAsync(() => props.api.getClub(), [props.api], {
    cache: QUERIES.club,
    what: 'the club settings',
  });
  const details = useAsync(
    async (): Promise<SettingsDetails> => {
      const [members, subscription] = await Promise.all([
        settle(props.api.listMembers()),
        settle(props.api.getSubscription()),
      ]);
      return { members, subscription };
    },
    [props.api],
    { keepLastOn: isOffline, cache: QUERIES.settingsDetails, what: "the club's members and plan" },
  );
  const loaded = details.status === 'ready' ? details.value : {};
  const me = useMyMembership(loaded.members);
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
              // The switcher and the breadcrumb load again too (MUTATION_TOUCHES).
              onSaved={(saved) => club.change(() => saved)}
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
      {admin ? <ClubCodes api={props.api} /> : null}
      {admin || details.members || details.subscription !== undefined ? (
        <SettingsCard title={CLUB_SETTINGS.summary.title}>
          <div className="grid empty:hidden">
            {details.members ? (
              <LinkRow
                href={pageHref('roster')}
                icon={Users}
                page={ADMIN_PAGES.roster}
                label={rosterSummary(details.members)}
              />
            ) : null}
            {details.subscription !== undefined ? (
              <LinkRow
                href={pageHref('billing')}
                icon={CreditCard}
                page={ADMIN_PAGES.billing}
                label={
                  status ? (
                    <StatusBadge status={status} />
                  ) : (
                    subscriptionLabel(details.subscription ?? null)
                  )
                }
              />
            ) : null}
          </div>
          {/* Admins only: what support asks for to find the club (Operator, Pilot clubs). */}
          {admin ? (
            <CopyField
              label={CLUB_SETTINGS.clubId.label}
              hint={CLUB_SETTINGS.clubId.hint}
              value={club.id}
              copyLabel={CLUB_SETTINGS.clubId.copy}
              inputClassName="tabular-nums"
            />
          ) : null}
        </SettingsCard>
      ) : null}
      <DangerZone api={props.api} club={club} details={details} admin={admin} />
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

/**
 * A row to another page: its icon and name, what it holds, then a chevron. Its name, from what it
 * shows, says where it goes first ("Open Members: 2 members, 1 admin"; UI Director, 2026-12-11).
 */
function LinkRow(props: { href: string; icon: LucideIcon; page: string; label: ReactNode }) {
  const Icon = props.icon;
  return (
    <a className={cn(listRow, '-mx-2 w-[calc(100%+1rem)]')} href={props.href}>
      <Icon aria-hidden className="text-muted-foreground" />
      <span className="flex-1 font-medium">
        <span className="sr-only">{CLUB_SETTINGS.summary.open} </span>
        {props.page}
        <span className="sr-only">: </span>
      </span>
      <span className="text-muted-foreground tabular-nums">{props.label}</span>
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
  // Where the property line is: the region the picker offers when the saved one differs.
  const near = propertyRegion(props.club.boundary);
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
      setError(requestFailedMessage(words.failed, e));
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
        {/* The radio region: admins only (members see a radio's region only in the app's
            Advanced radio settings), in plain words with the code small under it. */}
        {props.admin ? (
          <LabelledField label={words.region} hint={words.regionHint} error={invalid.region}>
            {(a11y) => (
              <>
                <NativeSelect
                  {...a11y}
                  required
                  wrapperClassName="max-w-phone"
                  value={draft.region}
                  onChange={(e) => edit('region')(e.target.value)}
                >
                  {/* A code saved before the list stays shown until another is picked. */}
                  {loraRegion(draft.region) ? null : (
                    <NativeSelectOption value={draft.region}>{draft.region}</NativeSelectOption>
                  )}
                  {LORA_REGIONS.map((r) => (
                    <NativeSelectOption key={r.code} value={r.code}>
                      {loraRegionLabel(r)}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
                <span className="grid gap-2">
                  <span className="text-small text-muted-foreground">
                    {words.regionCode(draft.region)}
                  </span>
                  {near && near.code !== draft.region ? (
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span>{words.regionAway(loraRegionLabel(near))}</span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => edit('region')(near.code)}
                      >
                        {words.useRegion(near.place)}
                      </Button>
                    </span>
                  ) : null}
                </span>
              </>
            )}
          </LabelledField>
        ) : null}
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
  const toast = useToast();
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
      toast({
        tone: 'success',
        title: CLUB_SETTINGS.locationSharing.saved(LOCATION_POLICY_LABELS[saved]),
      });
      if (saved === 'zone') setAskReset(true);
    } catch (e) {
      // The club API's own refusal of Zone only (members' apps behind) is the same wait.
      if (e instanceof ClubApiRequestError && e.code === 'conflict') setWaiting(ZONE_ONLY_REFUSED);
      else setError(requestFailedMessage(CLUB_SETTINGS.locationSharing.failed, e));
    } finally {
      setBusy(false);
    }
  };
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

/**
 * Club QR codes (admins): Make a Club QR code opens the invite here (UI Director A13), the same
 * Dialog as Members' Invite members; the invites made are listed on Members.
 */
function ClubCodes(props: { api: ClubApi }) {
  return (
    <SettingsCard title={RESET_CLUB_KEY.section}>
      <p className={formNote}>{CLUB_SETTINGS.qrCodes.line}</p>
      <ClubInvite
        api={props.api}
        trigger={
          <Button variant="outline" className="justify-self-start">
            <QrCode aria-hidden />
            {CLUB_SETTINGS.qrCodes.open}
          </Button>
        }
      />
    </SettingsCard>
  );
}

/**
 * The danger zone at the bottom, one row each (what it does, then its button): Reset club key
 * (admins; every Club QR code made before it stops working, ResetClubKeyDialog), Leave club
 * (everyone) and Delete club (admins), each asked with what it means first (ClubEndDialogs).
 * Whether a rule already says no comes from the roster and plan as loaded (leaveClubBlock,
 * planKeepsClub); the club service holds the same rules. Done, the page goes to My club, which
 * looks the account's clubs up again.
 */
function DangerZone(props: { api: ClubApi; club: Club; details: SettingsDetails; admin: boolean }) {
  const { api, club, details, admin } = props;
  const [open, setOpen] = useState<'reset' | 'leave' | 'delete' | null>(null);
  const me = useMyMembership(details.members);
  const toast = useToast();
  const leaveBlock =
    me && details.members ? leaveClubBlock(details.members, me.userId, new Date()) : null;
  const deleteBlock = planKeepsClub(details.subscription) ? 'planOn' : null;
  const opener = (which: 'reset' | 'leave' | 'delete') => (isOpen: boolean) =>
    setOpen(isOpen ? which : null);
  /**
   * Gone from the club: say so, forget what the pages kept, and look the clubs up again (the
   * shell's, as the change invalidated them: MUTATION_TOUCHES).
   */
  const ended = (done: string) => {
    toast({ tone: 'success', title: done });
    clearQueryCache();
    window.location.hash = pageHref(HOME_PATH);
  };
  return (
    <SettingsCard title={CLUB_SETTINGS.dangerZone} danger>
      <ul className="m-0 grid list-none p-0">
        {admin ? (
          <DangerRow
            name={RESET_CLUB_KEY.action}
            hint={RESET_CLUB_KEY.hint}
            icon={KeyRound}
            onPress={() => setOpen('reset')}
          />
        ) : null}
        <DangerRow
          name={LEAVE_CLUB.action}
          hint={LEAVE_CLUB.hint}
          icon={DoorOpen}
          quiet
          onPress={() => setOpen('leave')}
        />
        {admin ? (
          <DangerRow
            name={DELETE_CLUB.action}
            hint={DELETE_CLUB.hint}
            icon={Trash2}
            onPress={() => setOpen('delete')}
          />
        ) : null}
      </ul>
      {admin ? (
        <ResetClubKeyDialog
          api={api}
          ask="reset"
          open={open === 'reset'}
          onOpenChange={opener('reset')}
        />
      ) : null}
      <LeaveClubDialog
        api={api}
        clubName={club.name}
        refusal={leaveBlock}
        open={open === 'leave'}
        onOpenChange={opener('leave')}
        onDone={() => ended(LEAVE_CLUB.done(club.name))}
      />
      {admin ? (
        <DeleteClubDialog
          api={api}
          clubName={club.name}
          refusal={deleteBlock}
          open={open === 'delete'}
          onOpenChange={opener('delete')}
          onDone={() => ended(DELETE_CLUB.done(club.name))}
        />
      ) : null}
    </SettingsCard>
  );
}

/**
 * One step in the danger zone: its name and what it does, its button at the end (under them on a
 * phone). Leave club's button is `quiet` (outlined): it ends only the person's own place in the
 * club; the others end something for everyone.
 */
function DangerRow(props: {
  name: string;
  hint: string;
  icon: LucideIcon;
  quiet?: boolean;
  onPress: () => void;
}) {
  const Icon = props.icon;
  return (
    <li className="grid gap-3 border-t border-border py-4 first:border-t-0 first:pt-0 last:pb-0 sm:grid-cols-[1fr_auto] sm:items-center">
      <p className="m-0 grid gap-1">
        <span className="font-medium">{props.name}</span>
        <span className={formNote}>{props.hint}</span>
      </p>
      <Button
        variant={props.quiet ? 'outline' : 'destructive'}
        className={cn(
          'justify-self-start sm:justify-self-end',
          props.quiet && 'text-destructive [&_svg]:text-destructive',
        )}
        onClick={props.onPress}
      >
        <Icon aria-hidden />
        {props.name}
      </Button>
    </li>
  );
}
