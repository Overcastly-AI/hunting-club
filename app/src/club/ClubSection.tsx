import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import {
  Crosshair,
  Globe,
  KeyRound,
  LogIn,
  LogOut,
  Map as MapIcon,
  MapPinned,
  Radio,
  RefreshCw,
  ShieldCheck,
  Tablet,
  UserPlus,
  UserRound,
  Users,
} from 'lucide-react-native';

import { makeUiStyles, spacing, uiText } from '../theme';
import { useClub, useClubMapBehind, useClubMapPacks, usePropertySelection } from './ClubProvider';
import { clubCopy } from './copy';
import {
  LOCATION_POLICIES,
  RESET_CLUB_KEY,
  formatBytes,
  hasClubFeatures,
  propertyLabel,
  type LocationPolicy,
} from '@huntclub/shared';
import { adminToolsOpen, entitlementOf } from './entitlement';
import { editCopy } from './edit/copy';
import { RefusedEdits } from './RefusedEdits';
import { ResetClubKeySheet } from './ResetClubKeySheet';
import { boardCopy } from '../board/copy';
import { BOARD_ROUTE, CLUB_MAP_ROUTE, MEMBERS_ROUTE, SIGN_IN_ROUTE } from './routes';
import type { LocalClub, PlanProperty } from './store';
import type { InviteRefusal } from './sync';
import {
  Alert,
  Badge,
  ListGroup,
  ListGroupBody,
  ListRow,
  ListRowIcon,
  RadioGroup,
  RadioGroupItem,
  Switch,
} from '../ui';
import { openWebAdmin } from './webAdmin';

const copy = clubCopy.section;

/**
 * Club mode on the Club tab: each club on this phone as a header (its name, your role, whether
 * its features are on) over its rows, then the club account's rows (Update club info and Sign
 * out, or Sign in). Rows, never full-width buttons. Sign in shows only while signed out.
 */
export function ClubSection({ now = Date.now }: { now?: () => number }) {
  const styles = useStyles();
  const {
    clubs,
    signedIn,
    cloudAvailable,
    sync,
    session,
    reload,
    inviteRefusals,
    radioClub,
    chooseRadioClub,
  } = useClub();
  const mapBehind = useClubMapBehind();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const runSync = async () => {
    setBusy(true);
    setFailed(false);
    try {
      setFailed((await sync()).failed > 0);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.section}>
      {clubs.length === 0 ? <Text style={styles.body}>{copy.none}</Text> : null}
      {clubs.map((club) => (
        <ClubEntry
          key={club.id}
          club={club}
          featuresOn={hasClubFeatures(entitlementOf(club), now())}
          adminTools={adminToolsOpen(club, now())}
          signedIn={signedIn}
          refusal={signedIn ? inviteRefusals[club.id] : undefined}
          radio={
            radioClub?.clubId === club.id ? (radioClub.channelSet ? 'on' : 'needsCode') : 'off'
          }
          // With more than one club, which one the radio hunts with is picked here (by id).
          {...(clubs.length > 1 ? { onUseOnRadio: () => void chooseRadioClub(club.id) } : {})}
        />
      ))}
      {mapBehind ? <Alert variant="info">{copy.mapBehind}</Alert> : null}
      {failed ? (
        <Alert variant="warning" live>
          {copy.syncFailed}
        </Alert>
      ) : null}
      {!cloudAvailable ? (
        clubs.length > 0 ? (
          <Alert variant="info">{copy.unavailable}</Alert>
        ) : null
      ) : (
        <ListGroup title={copy.account}>
          {/* Signed in, even with no club here yet: a sync brings the account's clubs. */}
          {signedIn ? (
            <ListRow
              key="sync"
              leading={<ListRowIcon icon={RefreshCw} />}
              title={busy ? copy.syncing : copy.sync}
              busy={busy}
              disabled={busy}
              onPress={() => void runSync()}
            />
          ) : null}
          {signedIn ? (
            <ListRow
              key="signOut"
              leading={<ListRowIcon icon={LogOut} />}
              title={copy.signOut}
              detail={copy.signedIn}
              onPress={() => void session.signOut().then(reload)}
            />
          ) : (
            <ListRow
              key="signIn"
              leading={<ListRowIcon icon={LogIn} />}
              title={copy.signIn}
              detail={copy.signedOut}
              chevron
              onPress={() => router.push(SIGN_IN_ROUTE)}
            />
          )}
        </ListGroup>
      )}
    </View>
  );
}

/**
 * Whether the radio hunts with this club: yes, yes but its Club QR code still has to be scanned
 * on this phone (no party may be started or joined until then), or another club.
 */
type ClubOnRadio = 'on' | 'needsCode' | 'off';

/**
 * One club: its header (name, role, features), what needs saying, then its rows: with more than
 * one club, whether the radio hunts with it (or a row to make it so); Members for
 * everyone once the club has synced, and for a signed-in admin Invite hunters and Web admin (both open the club admin in
 * the browser: the Club QR code, billing and map packs are made there), Edit club map, Clubhouse
 * board (Board mode) and Reset club key (ResetClubKeySheet).
 */
function ClubEntry({
  club,
  featuresOn,
  adminTools,
  signedIn,
  refusal,
  radio,
  onUseOnRadio,
}: {
  club: LocalClub;
  featuresOn: boolean;
  /** Its admin, with its plan on (adminToolsOpen): Edit club map and Clubhouse board, offline. */
  adminTools: boolean;
  signedIn: boolean;
  /** Why the club refused this phone's invite at the last sync, if it did. */
  refusal: InviteRefusal | undefined;
  radio: ClubOnRadio;
  /** Given with more than one club: puts this one on the radio. */
  onUseOnRadio?: () => void;
}) {
  const styles = useStyles();
  // Synced and still on the roster: a club that took this account off keeps only its radio.
  const synced = club.syncedAt !== null && club.role !== null;
  const offRoster = club.syncedAt !== null && club.role === null && !club.pendingInvite;
  const admin = signedIn && club.role === 'admin';
  const memberCount = useMemberCount(club);
  const membersDetail = memberCount ? copy.memberCount(memberCount) : undefined;
  const [resetOpen, setResetOpen] = useState(false);
  return (
    <View style={styles.club}>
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
      {club.pendingInvite ? <PendingInvite signedIn={signedIn} refusal={refusal} /> : null}
      {offRoster ? <Alert variant="info">{copy.notOnRoster}</Alert> : null}
      {radio === 'needsCode' ? <Alert variant="warning">{copy.clubCodeNeeded}</Alert> : null}
      {synced && !featuresOn ? <Alert variant="warning">{copy.featuresClosed}</Alert> : null}
      {/* Map edits from this phone the club refused: what did not save, and why. */}
      <RefusedEdits clubId={club.id} />
      {synced ? <ClubProperties club={club} onRadio={radio !== 'off'} /> : null}
      <LocationSharing club={club} admin={admin} />
      {/* Club admins draw the property line and place stands; members never see this. */}
      <ListGroup>
        {onUseOnRadio && radio !== 'off' ? (
          <ListRow
            key="radio"
            leading={<ListRowIcon icon={Radio} />}
            title={copy.onRadio}
            detail={copy.onRadioHint}
            accessibilityLabel={`${copy.onRadio}. ${copy.onRadioHint}`}
          />
        ) : null}
        {onUseOnRadio && radio === 'off' ? (
          <ListRow
            key="useOnRadio"
            leading={<ListRowIcon icon={Radio} />}
            title={copy.useOnRadio}
            detail={copy.useOnRadioHint}
            accessibilityLabel={`${copy.useOnRadio}. ${copy.useOnRadioHint}`}
            onPress={onUseOnRadio}
          />
        ) : null}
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
        {admin ? (
          <ListRow
            key="invite"
            leading={<ListRowIcon icon={UserPlus} />}
            title={copy.invite}
            detail={copy.inviteHint}
            accessibilityLabel={`${copy.invite}. ${copy.inviteHint}`}
            onPress={() => openWebAdmin('roster')}
          />
        ) : null}
        {admin ? (
          <ListRow
            key="webAdmin"
            leading={<ListRowIcon icon={Globe} />}
            title={copy.webAdmin}
            detail={copy.webAdminHint}
            accessibilityLabel={`${copy.webAdmin}. ${copy.webAdminHint}`}
            onPress={() => openWebAdmin()}
          />
        ) : null}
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
        {/* Board mode follows the club the radio hunts with, so it is offered on that club only. */}
        {adminTools && radio !== 'off' ? (
          <ListRow
            key="board"
            leading={<ListRowIcon icon={Tablet} />}
            title={boardCopy.title}
            detail={boardCopy.entryHint}
            chevron
            accessibilityLabel={`${boardCopy.title}. ${boardCopy.entryHint}`}
            onPress={() => router.push(BOARD_ROUTE)}
          />
        ) : null}
        {/* Rarely needed, so last: every older Club QR code stops working. */}
        {admin ? (
          <ListRow
            key="resetKey"
            leading={<ListRowIcon icon={KeyRound} />}
            title={RESET_CLUB_KEY.action}
            detail={RESET_CLUB_KEY.hint}
            accessibilityLabel={`${RESET_CLUB_KEY.action}. ${RESET_CLUB_KEY.hint}`}
            onPress={() => setResetOpen(true)}
          />
        ) : null}
      </ListGroup>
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

/**
 * The club's properties as last synced (offline): each one's name and acreage over its map pack
 * on this phone and its size. For the club the radio hunts with (the one the Map tab draws), a
 * tap picks the property and shows it on the map, where Fit property fits it.
 */
function ClubProperties({ club, onRadio }: { club: LocalClub; onRadio: boolean }) {
  const properties = useClubProperties(club);
  const packs = useClubMapPacks();
  const { selectProperty } = usePropertySelection();
  if (properties.length === 0) return null;
  return (
    <ListGroup title={copy.properties}>
      {properties.map((property) => {
        const own = packs.filter((p) => p.clubId === club.id && p.propertyId === property.id);
        const size = own.reduce((sum, p) => sum + p.sizeBytes, 0);
        const detail = own.length ? copy.packOnPhone(formatBytes(size)) : copy.noPackOnPhone;
        const title = propertyLabel(property);
        return (
          <ListRow
            key={property.id}
            leading={<ListRowIcon icon={MapIcon} />}
            title={title}
            detail={detail}
            {...(onRadio
              ? {
                  chevron: true,
                  accessibilityLabel: `${copy.showOnMap(property.name)}. ${title}. ${detail}`,
                  onPress: () => {
                    selectProperty(property.id);
                    router.navigate('/');
                  },
                }
              : { accessibilityLabel: `${title}. ${detail}` })}
          />
        );
      })}
    </ListGroup>
  );
}

const locationCopy = clubCopy.location;

/**
 * Location sharing: the club's policy (Exact location or Zone only). A signed-in admin picks it
 * (needs signal; Zone only waits until every member's app knows it); a member reads it. Under
 * Zone only, every hunter has their own Show my exact location (on this phone, works offline).
 */
function LocationSharing({ club, admin }: { club: LocalClub; admin: boolean }) {
  const { setLocationPolicy, setShowExact } = useClub();
  const [saving, setSaving] = useState<LocationPolicy | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // Just switched to Zone only: Reset club key is recommended, so codes from before stop working.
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
  return (
    <>
      <ListGroup title={locationCopy.title}>
        {admin ? (
          <ListGroupBody>
            <RadioGroup value={policy} onValueChange={(next) => void choose(next)}>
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

/** The club's properties as saved on this phone, re-read after each sync. */
function useClubProperties(club: LocalClub): PlanProperty[] {
  const { loadPlan } = useClub();
  const [properties, setProperties] = useState<PlanProperty[]>([]);
  useEffect(() => {
    let live = true;
    void loadPlan(club.id).then((plan) => live && setProperties(plan.properties));
    return () => {
      live = false;
    };
  }, [club.id, club.syncedAt, loadPlan]);
  return properties;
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

/** How many members the club's saved roster has (0 before the first sync), re-read after each. */
function useMemberCount(club: LocalClub): number {
  const { loadMembers } = useClub();
  const [count, setCount] = useState(0);
  useEffect(() => {
    let live = true;
    void loadMembers(club.id).then((members) => live && setCount(members.length));
    return () => {
      live = false;
    };
  }, [club.id, club.syncedAt, loadMembers]);
  return count;
}

const useStyles = makeUiStyles((ui) => ({
  section: { gap: spacing[4] },
  club: { gap: spacing[3] },
  header: { gap: spacing[1] },
  nameRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing[2] },
  name: { ...uiText('title'), color: ui.colors.foreground },
  status: { ...uiText('body'), color: ui.colors['muted-foreground'] },
  body: { ...uiText('body'), color: ui.colors['muted-foreground'] },
}));
