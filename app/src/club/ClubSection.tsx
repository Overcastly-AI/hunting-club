import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import {
  LogIn,
  LogOut,
  Map as MapIcon,
  RefreshCw,
  ShieldCheck,
  UserRound,
} from 'lucide-react-native';

import { makeUiStyles, spacing, uiText } from '../theme';
import { useClub } from './ClubProvider';
import { clubCopy } from './copy';
import { hasClubFeatures } from '@huntclub/shared';
import { entitlementOf } from './entitlement';
import { editCopy } from './edit/copy';
import { RefusedEdits } from './RefusedEdits';
import { CLUB_MAP_ROUTE, SIGN_IN_ROUTE } from './routes';
import type { LocalClub } from './store';
import { Alert, Badge, ListGroup, ListRow, ListRowIcon } from '../ui';

const copy = clubCopy.section;

/**
 * Club mode on the Club tab: each club on this phone as a header (its name, your role, whether
 * its features are on) over its rows, then the club account's rows (Update club info and Sign
 * out, or Sign in). Rows, never full-width buttons. Sign in shows only while signed out.
 */
export function ClubSection({ now = Date.now }: { now?: () => number }) {
  const styles = useStyles();
  const { clubs, signedIn, cloudAvailable, sync, session, reload } = useClub();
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
        />
      ))}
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

/** One club: its header (name, role, features), what needs saying, then its rows. */
function ClubEntry({ club, featuresOn }: { club: LocalClub; featuresOn: boolean }) {
  const styles = useStyles();
  const synced = club.syncedAt !== null;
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
      {club.pendingInvite ? <Alert variant="info">{copy.pending}</Alert> : null}
      {synced && !featuresOn ? <Alert variant="warning">{copy.featuresClosed}</Alert> : null}
      {/* Map edits from this phone the club refused: what did not save, and why. */}
      <RefusedEdits clubId={club.id} />
      {/* Club admins draw the property line and place stands; members never see this. */}
      <ListGroup>
        {club.role === 'admin' && featuresOn ? (
          <ListRow
            leading={<ListRowIcon icon={MapIcon} />}
            title={editCopy.entry}
            detail={editCopy.entryHint}
            chevron
            accessibilityLabel={`${editCopy.entry}. ${editCopy.entryHint}`}
            onPress={() => router.push({ pathname: CLUB_MAP_ROUTE, params: { clubId: club.id } })}
          />
        ) : null}
      </ListGroup>
    </View>
  );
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
