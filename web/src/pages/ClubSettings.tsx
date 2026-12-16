import {
  ADMIN_PAGES,
  type Club,
  CLUB_SETTINGS,
  formatAcres,
  type Member,
  pluralize,
  RESET_CLUB_KEY,
} from '@huntclub/shared';
import { Button } from '@huntclub/ui/components/button';
import { cn } from '@huntclub/ui/lib/utils';
import { ChevronRight, CreditCard, PenLine, QrCode, Users, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ClubApi } from '../api/types';
import { clubStatus, subscriptionLabel } from '../billingStatus';
import { ClubInvite } from '../components/ClubInvite';
import { CopyField } from '../components/CopyField';
import { formNote } from '../components/formText';
import { Loadable } from '../components/Loadable';
import { Page } from '../components/Page';
import { QUERIES } from '../components/queryCache';
import { StatusBadge } from '../components/StatusBadge';
import { isLoading, isOffline, useAsync } from '../components/useAsync';
import { editOnMyClub } from '../map/editIntent';
import { SETTINGS_COLUMN } from '../shell/layout';
import { listRow } from '../shell/listRow';
import { pageHref } from '../shell/routes';
import { useMyMembership } from '../signedInUser';
import { ClubDetailsCard } from './ClubDetailsCard';
import { ClubTimeZone } from './ClubTimeZone';
import { DangerZone } from './DangerZone';
import { LocationSharing } from './LocationSharing';
import { SettingsCard, type SettingsDetails } from './settingsCard';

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
 * Location sharing, the club's time zone, Club QR codes, the roster and plan at a glance with the Club ID for support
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
              refreshing={isLoading(club)}
              // The switcher and the breadcrumb load again too (MUTATION_TOUCHES).
              onSaved={(saved) => club.change(() => saved)}
            />
          ) : null
        }
      </Loadable>
    </Page>
  );
}

interface ColumnProps {
  api: ClubApi;
  club: Club;
  details: SettingsDetails;
  admin: boolean;
}

function SettingsColumn(
  props: ColumnProps & { refreshing: boolean; onSaved: (club: Club) => void },
) {
  const { club, details, admin } = props;
  return (
    <div className={SETTINGS_COLUMN}>
      <ClubDetailsCard
        api={props.api}
        club={club}
        admin={admin}
        refreshing={props.refreshing}
        onSaved={props.onSaved}
      />
      <PropertyLineCard club={club} admin={admin} />
      <LocationSharing
        api={props.api}
        club={club}
        members={details.members ?? []}
        admin={admin}
        onSaved={props.onSaved}
      />
      <ClubTimeZone api={props.api} club={club} admin={admin} onSaved={props.onSaved} />
      {admin ? <ClubCodes api={props.api} /> : null}
      {admin || details.members || details.subscription !== undefined ? (
        <ClubSummary {...props} />
      ) : null}
      <DangerZone api={props.api} club={club} details={details} admin={admin} />
    </div>
  );
}

/** The property line's acreage; an admin's Edit opens it on My club's map. */
function PropertyLineCard(props: { club: Club; admin: boolean }) {
  const { club } = props;
  return (
    <SettingsCard title={CLUB_SETTINGS.propertyLine.title}>
      <p className="m-0 text-body tabular-nums">
        {club.acreage === undefined ? CLUB_SETTINGS.propertyLine.none : formatAcres(club.acreage)}
      </p>
      {props.admin ? (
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
  );
}

/** The roster and plan at a glance, each a row to its page, and the Club ID for support (admins). */
function ClubSummary(props: ColumnProps) {
  const { club, details, admin } = props;
  const status = details.subscription === undefined ? undefined : clubStatus(details.subscription);
  return (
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
              status ? <StatusBadge status={status} /> : subscriptionLabel(details.subscription)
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
