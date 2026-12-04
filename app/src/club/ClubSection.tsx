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
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ListRow,
  ListRowIcon,
} from '../ui';

const copy = clubCopy.section;

/** Club mode on the Club tab: the clubs on this phone, sign-in and sync. */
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
    <Card>
      <CardHeader>
        <CardTitle>{copy.heading}</CardTitle>
      </CardHeader>
      <CardContent>
        {clubs.length === 0 ? <Text style={styles.body}>{copy.none}</Text> : null}
        {clubs.map((club) => (
          <View key={club.id} style={styles.club}>
            <View style={styles.nameRow}>
              <Text style={styles.name}>{club.name}</Text>
              {club.role ? (
                <Badge
                  variant={club.role === 'admin' ? 'info' : 'secondary'}
                  icon={club.role === 'admin' ? ShieldCheck : UserRound}
                  label={copy.role[club.role]}
                />
              ) : null}
            </View>
            {club.pendingInvite ? <Alert variant="info">{copy.pending}</Alert> : null}
            {/* Map edits from this phone the club refused: what did not save, and why. */}
            <RefusedEdits clubId={club.id} />
            {club.syncedAt !== null ? (
              hasClubFeatures(entitlementOf(club), now()) ? (
                <Badge variant="success" label={copy.featuresOpen} />
              ) : (
                <Alert variant="warning">{copy.featuresClosed}</Alert>
              )
            ) : null}
            {/* Club admins draw the property line and place stands; members never see this. */}
            {club.role === 'admin' && hasClubFeatures(entitlementOf(club), now()) ? (
              <ListRow
                divided={false}
                leading={<ListRowIcon icon={MapIcon} />}
                title={editCopy.entry}
                detail={editCopy.entryHint}
                chevron
                accessibilityLabel={`${editCopy.entry}. ${editCopy.entryHint}`}
                onPress={() =>
                  router.push({ pathname: CLUB_MAP_ROUTE, params: { clubId: club.id } })
                }
              />
            ) : null}
          </View>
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
        ) : signedIn ? (
          <>
            {clubs.length > 0 ? (
              <Button
                variant="outline"
                icon={RefreshCw}
                label={busy ? copy.syncing : copy.sync}
                loading={busy}
                onPress={() => void runSync()}
              />
            ) : null}
            <Button
              variant="ghost"
              icon={LogOut}
              label={copy.signOut}
              onPress={() => void session.signOut().then(reload)}
            />
          </>
        ) : (
          <Button
            variant="outline"
            icon={LogIn}
            label={copy.signIn}
            onPress={() => router.push(SIGN_IN_ROUTE)}
          />
        )}
      </CardContent>
    </Card>
  );
}

const useStyles = makeUiStyles((ui) => ({
  club: { gap: spacing.sm },
  nameRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  name: { ...uiText('title'), color: ui.colors.foreground },
  body: { ...uiText('body'), color: ui.colors['muted-foreground'] },
}));
