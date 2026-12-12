import { CLUB_SETTINGS, RESET_CLUB_KEY } from '@huntclub/shared';
import { router } from 'expo-router';
import {
  Globe,
  KeyRound,
  Map as MapIcon,
  Radio,
  Settings,
  ShieldCheck,
  UserPlus,
  UserRound,
  Users,
} from 'lucide-react-native';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { BoardEntryRow, boardEntry } from '../board/BoardEntryRow';
import { makeUiStyles, spacing, uiText } from '../theme';
import { Alert, Badge, ListGroup, ListRow, ListRowIcon } from '../ui';
import { ClubProperties, useMemberCount } from './ClubProperties';
import { clubCopy } from './copy';
import { editCopy } from './edit/copy';
import { LocationSharing } from './LocationSharing';
import { RefusedEdits } from './RefusedEdits';
import { ResetClubKeySheet } from './ResetClubKeySheet';
import { CLUB_DETAILS_ROUTE, CLUB_MAP_ROUTE, MEMBERS_ROUTE } from './routes';
import { endedHere, type LocalClub } from './store';
import type { InviteRefusal } from './sync';
import { openWebAdmin } from './webAdmin';

const copy = clubCopy.section;

/**
 * Whether the radio hunts with this club: yes, yes but its Club QR code still has to be scanned
 * on this phone (no party may be started or joined until then), or another club.
 */
export type ClubOnRadio = 'on' | 'needsCode' | 'off';

type Props = {
  club: LocalClub;
  featuresOn: boolean;
  /** Its admin, with its plan on (adminToolsOpen): Edit club map, offline. */
  adminTools: boolean;
  signedIn: boolean;
  /** Why the club refused this phone's invite at the last sync, if it did. */
  refusal: InviteRefusal | undefined;
  radio: ClubOnRadio;
  /** Given with more than one club: puts this one on the radio. */
  onUseOnRadio?: () => void;
};

/** What the club's rows depend on: synced and on the roster, and a signed-in admin. */
type ClubStanding = Props & { synced: boolean; admin: boolean };

/**
 * One club: its header (name, role, features), what needs saying, then its rows: with more than
 * one club, whether the radio hunts with it (or a row to make it so); Members for
 * everyone once the club has synced, and for a signed-in admin Invite hunters and Web admin (both open the club admin in
 * the browser: the Club QR code, billing and map packs are made there) and Edit club map; the
 * Clubhouse board for everyone (open while the plan is on, else locked: BoardEntryRow); and for
 * a signed-in admin Reset club key (ResetClubKeySheet). A signed-in admin's first row is
 * Edit club (ClubDetailsScreen); a signed-in member's is Club settings (the same screen, where
 * they leave the club).
 */
export function ClubEntry(props: Props) {
  const styles = useStyles();
  const { club, signedIn, radio } = props;
  // Synced and still on the roster: a club that took this account off keeps only its radio.
  const synced = club.syncedAt !== null && club.role !== null;
  const admin = signedIn && club.role === 'admin';
  const standing = { ...props, synced, admin };
  const [resetOpen, setResetOpen] = useState(false);
  return (
    <View style={styles.club}>
      <ClubHeader {...standing} />
      <ClubSettingsGroup {...standing} />
      <ClubNotices {...standing} />
      {synced ? <ClubProperties club={club} onRadio={radio !== 'off'} /> : null}
      <LocationSharing club={club} admin={admin} />
      <ClubRows {...standing} onResetKey={() => setResetOpen(true)} />
      {admin ? (
        <ResetClubKeySheet
          clubId={club.id}
          ask="reset"
          visible={resetOpen}
          onClose={() => setResetOpen(false)}
        />
      ) : null}
    </View>
  );
}

/** The club's name, your role, and whether its features are on. */
function ClubHeader({ club, synced, featuresOn }: ClubStanding) {
  const styles = useStyles();
  return (
    <View style={styles.header}>
      <View style={styles.nameRow}>
        <Text accessibilityRole="header" style={styles.name}>
          {club.name}
        </Text>
        {club.role ? (
          <Badge
            variant={club.role === 'admin' ? 'info' : 'secondary'}
            icon={club.role === 'admin' ? ShieldCheck : UserRound}
            label={copy.role[club.role]}
          />
        ) : null}
      </View>
      {synced && featuresOn ? <Text style={styles.status}>{copy.featuresOpen}</Text> : null}
    </View>
  );
}

/**
 * Its own settings first, so an admin finds them in two taps (UI Director, 2026-12-11): Edit
 * club for an admin; a member's way to Leave club (Club settings, as the web admin's page is
 * named).
 */
function ClubSettingsGroup({ club, signedIn, synced, admin }: ClubStanding) {
  const open = () => router.push({ pathname: CLUB_DETAILS_ROUTE, params: { clubId: club.id } });
  if (admin) {
    return (
      <ListGroup>
        <ListRow
          key="editClub"
          leading={<ListRowIcon icon={Settings} />}
          title={CLUB_SETTINGS.open}
          detail={CLUB_SETTINGS.openHint}
          chevron
          accessibilityLabel={`${CLUB_SETTINGS.open}. ${CLUB_SETTINGS.openHint}`}
          onPress={open}
        />
      </ListGroup>
    );
  }
  if (!signedIn || !synced) return null;
  return (
    <ListGroup>
      <ListRow
        key="clubSettings"
        leading={<ListRowIcon icon={Settings} />}
        title={CLUB_SETTINGS.title}
        detail={copy.settingsHint}
        chevron
        accessibilityLabel={`${CLUB_SETTINGS.title}. ${copy.settingsHint}`}
        onPress={open}
      />
    </ListGroup>
  );
}

/** What needs saying about the club: its invite, off the roster, its code, its plan, refusals. */
function ClubNotices({ club, signedIn, refusal, radio, synced, featuresOn }: ClubStanding) {
  return (
    <>
      {club.pendingInvite ? <PendingInvite signedIn={signedIn} refusal={refusal} /> : null}
      {endedHere(club) ? <Alert variant="info">{copy.notOnRoster}</Alert> : null}
      {radio === 'needsCode' ? <Alert variant="warning">{copy.clubCodeNeeded}</Alert> : null}
      {synced && !featuresOn ? <Alert variant="warning">{copy.featuresClosed}</Alert> : null}
      {/* Map edits from this phone the club refused: what did not save, and why. */}
      <RefusedEdits clubId={club.id} />
    </>
  );
}

/**
 * A club joined on the radio but not on its roster yet: sign in (signed out), it happens with
 * signal (signed in), or why the club refused the invite and what to do.
 */
function PendingInvite({
  signedIn,
  refusal,
}: {
  signedIn: boolean;
  refusal: InviteRefusal | undefined;
}) {
  if (refusal)
    return (
      <Alert variant="warning" title={copy.notAdded} live>
        {copy.inviteRefused(refusal)}
      </Alert>
    );
  return <Alert variant="info">{signedIn ? copy.pendingSignedIn : copy.pending}</Alert>;
}

/**
 * The club's rows. Club admins draw the property line and place stands; members never see
 * those. Each row stays a direct child of the group (its hairlines go between the rows shown).
 */
function ClubRows(standing: ClubStanding & { onResetKey: () => void }) {
  const { club, radio, synced, admin, adminTools, featuresOn, onResetKey } = standing;
  const membersDetail = useMembersDetail(club);
  return (
    <ListGroup>
      {radioRow(standing)}
      {synced ? (
        <ListRow
          key="members"
          leading={<ListRowIcon icon={Users} />}
          title={copy.members}
          detail={membersDetail}
          chevron
          accessibilityLabel={membersDetail ? `${copy.members}. ${membersDetail}` : copy.members}
          onPress={() => router.push({ pathname: MEMBERS_ROUTE, params: { clubId: club.id } })}
        />
      ) : null}
      {admin ? webAdminRows() : null}
      {adminTools ? (
        <ListRow
          key="editMap"
          leading={<ListRowIcon icon={MapIcon} />}
          title={editCopy.entry}
          detail={editCopy.entryHint}
          chevron
          accessibilityLabel={`${editCopy.entry}. ${editCopy.entryHint}`}
          onPress={() => router.push({ pathname: CLUB_MAP_ROUTE, params: { clubId: club.id } })}
        />
      ) : null}
      {/* Board mode follows the club the radio hunts with, so it is offered on that club only:
          for every member while its plan is on (the signed entitlement, offline too), else locked. */}
      {radio !== 'off' ? (
        <BoardEntryRow key="board" entry={boardEntry({ featuresOn, synced })} />
      ) : null}
      {/* Rarely needed, so last: every older Club QR code stops working. */}
      {admin ? (
        <ListRow
          key="resetKey"
          leading={<ListRowIcon icon={KeyRound} />}
          title={RESET_CLUB_KEY.action}
          detail={RESET_CLUB_KEY.hint}
          accessibilityLabel={`${RESET_CLUB_KEY.action}. ${RESET_CLUB_KEY.hint}`}
          onPress={onResetKey}
        />
      ) : null}
    </ListGroup>
  );
}

/** With more than one club: the radio hunts with this one, or a row to make it so. */
function radioRow({ radio, onUseOnRadio }: ClubStanding) {
  if (!onUseOnRadio) return null;
  return radio !== 'off' ? (
    <ListRow
      key="radio"
      leading={<ListRowIcon icon={Radio} />}
      title={copy.onRadio}
      detail={copy.onRadioHint}
      accessibilityLabel={`${copy.onRadio}. ${copy.onRadioHint}`}
    />
  ) : (
    <ListRow
      key="useOnRadio"
      leading={<ListRowIcon icon={Radio} />}
      title={copy.useOnRadio}
      detail={copy.useOnRadioHint}
      accessibilityLabel={`${copy.useOnRadio}. ${copy.useOnRadioHint}`}
      onPress={onUseOnRadio}
    />
  );
}

/** A signed-in admin's Invite hunters and Web admin: both open the club admin in the browser. */
function webAdminRows() {
  return [
    <ListRow
      key="invite"
      leading={<ListRowIcon icon={UserPlus} />}
      title={copy.invite}
      detail={copy.inviteHint}
      accessibilityLabel={`${copy.invite}. ${copy.inviteHint}`}
      onPress={() => openWebAdmin('roster')}
    />,
    <ListRow
      key="webAdmin"
      leading={<ListRowIcon icon={Globe} />}
      title={copy.webAdmin}
      detail={copy.webAdminHint}
      accessibilityLabel={`${copy.webAdmin}. ${copy.webAdminHint}`}
      onPress={() => openWebAdmin()}
    />,
  ];
}

/** The Members row's detail: how many the saved roster has (none before the first sync). */
function useMembersDetail(club: LocalClub): string | undefined {
  const memberCount = useMemberCount(club);
  return memberCount ? copy.memberCount(memberCount) : undefined;
}

const useStyles = makeUiStyles((ui) => ({
  club: { gap: spacing[3] },
  header: { gap: spacing[1] },
  nameRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing[2] },
  name: { ...uiText('title'), color: ui.colors.foreground },
  status: { ...uiText('body'), color: ui.colors['muted-foreground'] },
}));
