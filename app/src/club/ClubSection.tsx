import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { LogIn, LogOut, RefreshCw, UserRoundX } from 'lucide-react-native';

import { makeUiStyles, spacing, uiText } from '../theme';
import { useClub, useClubMapBehind, type ClubState } from './ClubProvider';
import { clubCopy } from './copy';
import { ACCOUNT_DELETION, hasClubFeatures } from '@huntclub/shared';
import { adminToolsOpen, entitlementOf } from './entitlement';
import { ClubSwitcher, CreateClubRow } from './ClubSwitcher';
import { ClubEntry } from './ClubEntry';
import { ClubIdentityHeader } from './ClubIdentityHeader';
import { syncedOnRoster, type LocalClub } from './store';
import { DeleteAccountSheet } from './DeleteAccountSheet';
import { BoardEntryRow } from '../board/BoardEntryRow';
import { SIGN_IN_ROUTE } from './routes';
import { Alert, ListGroup, ListRow, ListRowIcon } from '../ui';

const copy = clubCopy.section;

/**
 * Club mode on the Club tab: the shown club's identity header (its name, your role, whether its
 * features are on, its readouts) above everything, the club switcher (with more than one club),
 * then the club's rows, then the club account's rows (Update club info, Create another club, Sign out
 * and Delete account, or Sign in). Rows, never full-width buttons. Sign in shows only while
 * signed out; a free hunter (no account) never sees Delete account.
 */
export function ClubSection({ now = Date.now }: { now?: () => number }) {
  const styles = useStyles();
  const club = useClub();
  const { clubs, cloudAvailable } = club;
  const mapBehind = useClubMapBehind();
  const { busy, failed, runSync } = useRunSync(club.sync);
  return (
    <View style={styles.section}>
      {clubs.length === 0 ? <Text style={styles.body}>{copy.none}</Text> : null}
      {/* A free hunter: the board as a locked club feature (no purchase in the app). */}
      {clubs.length === 0 ? (
        <ListGroup>
          <BoardEntryRow entry="clubPlan" />
        </ListGroup>
      ) : null}
      {/* The club the switcher shows under its header; the others are a tap away there. */}
      {club.currentClub ? (
        <ShownClub key={club.currentClub.id} shown={club.currentClub} club={club} now={now} />
      ) : (
        <ClubSwitcher />
      )}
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
        <ClubAccount club={club} busy={busy} onSync={() => void runSync()} />
      )}
    </View>
  );
}

/**
 * The club shown: its identity header above the switcher (with more than one club), then its
 * notices and rows.
 */
function ShownClub({ shown, club, now }: { shown: LocalClub; club: ClubState; now: () => number }) {
  const { clubs, signedIn, inviteRefusals, radioClub, chooseRadioClub } = club;
  const featuresOn = hasClubFeatures(entitlementOf(shown), now());
  return (
    <>
      <ClubIdentityHeader
        club={shown}
        synced={syncedOnRoster(shown)}
        featuresOn={featuresOn}
        now={now()}
      />
      <ClubSwitcher />
      <ClubEntry
        club={shown}
        featuresOn={featuresOn}
        adminTools={adminToolsOpen(shown, now())}
        signedIn={signedIn}
        refusal={signedIn ? inviteRefusals[shown.id] : undefined}
        radio={radioClub?.clubId === shown.id ? (radioClub.channelSet ? 'on' : 'needsCode') : 'off'}
        // With more than one club, which one the radio hunts with is picked here (by id).
        {...(clubs.length > 1 ? { onUseOnRadio: () => void chooseRadioClub(shown.id) } : {})}
      />
    </>
  );
}

/** Sync now on the Club tab: busy while it runs, and whether anything failed. */
function useRunSync(sync: ClubState['sync']) {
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
  return { busy, failed, runSync };
}

/** The club account's rows (Sync, Create another club, Sign out and Delete account, or Sign in). */
function ClubAccount({
  club,
  busy,
  onSync,
}: {
  club: ClubState;
  busy: boolean;
  onSync: () => void;
}) {
  const { signedIn } = club;
  const [deleteOpen, setDeleteOpen] = useState(false);
  return (
    <>
      <ListGroup title={copy.account}>
        {/* Signed in, even with no club here yet: a sync brings the account's clubs. */}
        {signedIn ? (
          <ListRow
            key="sync"
            leading={<ListRowIcon icon={RefreshCw} />}
            title={busy ? copy.syncing : copy.sync}
            busy={busy}
            disabled={busy}
            onPress={onSync}
          />
        ) : null}
        {/* The account's: Create another club, or the club limit in its place (job A19). */}
        {signedIn ? <CreateClubRow key="create" /> : null}
        {signInOutRow(club)}
        {/* Last: needs signal, and rarely wanted. */}
        {signedIn ? (
          <ListRow
            key="deleteAccount"
            leading={<ListRowIcon icon={UserRoundX} />}
            title={ACCOUNT_DELETION.action}
            detail={ACCOUNT_DELETION.hint}
            accessibilityLabel={`${ACCOUNT_DELETION.action}. ${ACCOUNT_DELETION.hint}`}
            onPress={() => setDeleteOpen(true)}
          />
        ) : null}
      </ListGroup>
      {signedIn ? (
        <DeleteAccountSheet visible={deleteOpen} onClose={() => setDeleteOpen(false)} />
      ) : null}
    </>
  );
}

/** Sign out while signed in, else Sign in. */
function signInOutRow({ signedIn, session, reload }: ClubState) {
  return signedIn ? (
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
  );
}

const useStyles = makeUiStyles((ui) => ({
  section: { gap: spacing[4] },
  body: { ...uiText('body'), color: ui.colors['muted-foreground'] },
}));
