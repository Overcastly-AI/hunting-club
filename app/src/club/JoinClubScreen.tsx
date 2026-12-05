import { decodeJoinUrl } from '@huntclub/mesh';
import type { MemberJoin } from '@huntclub/shared';
import { router } from 'expo-router';
import { LogIn, UserPlus } from 'lucide-react-native';
import { useState } from 'react';
import { Text } from 'react-native';

import { Screen } from '../components/Screen';
import { joinCodeKind } from '../party/codeKind';
import { ProfileFields, useProfileDraft } from '../profile/ProfileFields';
import { useClub } from './ClubProvider';
import { clubCopy } from './copy';
import { SIGN_IN_ROUTE } from './routes';
import { makeUiStyles, uiText } from '../theme';
import { Alert, Button } from '../ui';

const copy = clubCopy.join;

/** The title: the club the Club QR code names ("Join Oak Ridge"), else "Join club". */
export function joinTitle(url: string | null): string {
  if (joinCodeKind(url) !== 'club' || !url) return copy.title;
  const link = decodeJoinUrl(url);
  return link.target.kind === 'club' && link.target.clubName
    ? copy.titleFor(link.target.clubName)
    : copy.title;
}

/** Opened by a Club QR code (huntclub://join?…&club=…&invite=…). Works offline. */
export function JoinClubScreen({ url, onDone }: { url: string | null; onDone: () => void }) {
  const { join, signedIn, cloudAvailable, myProfile, inviteRefusals } = useClub();
  /** The club joined from this code, once saved on the phone. */
  const [joined, setJoined] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const styles = useStyles();
  const kind = joinCodeKind(url);
  const title = joinTitle(url);

  if (kind !== 'club' || !url) {
    return (
      <Screen title={title}>
        {kind === 'party' ? (
          <Alert variant="info">{copy.notClub}</Alert>
        ) : (
          <Alert variant="warning">{copy.badLink}</Alert>
        )}
        <Button variant="default" label={copy.done} onPress={onDone} />
      </Screen>
    );
  }

  if (joined) {
    // One main action: finish joining when sign-in is possible, otherwise Done.
    const canSignIn = !signedIn && cloudAvailable;
    const refusal = signedIn ? inviteRefusals[joined] : undefined;
    return (
      <Screen title={title}>
        <Alert variant="success">{copy.joined}</Alert>
        {refusal ? (
          <Alert variant="warning" title={clubCopy.section.notAdded} live>
            {clubCopy.section.inviteRefused(refusal)}
          </Alert>
        ) : null}
        {canSignIn ? <Text style={styles.body}>{copy.signInNext}</Text> : null}
        {canSignIn ? (
          <Button
            variant="default"
            size="lg"
            icon={LogIn}
            label={copy.signInToFinish}
            onPress={() => router.replace(SIGN_IN_ROUTE)}
          />
        ) : null}
        <Button variant={canSignIn ? 'outline' : 'default'} label={copy.done} onPress={onDone} />
      </Screen>
    );
  }

  // Remount when the onboarding profile arrives so it prefills the fields.
  return (
    <JoinForm
      key={myProfile ? 'profile' : 'empty'}
      title={title}
      initial={myProfile}
      busy={busy}
      failed={failed}
      onJoin={(profile) => {
        setBusy(true);
        setFailed(false);
        join(url, profile)
          .then(setJoined)
          .catch(() => setFailed(true))
          .finally(() => setBusy(false));
      }}
    />
  );
}

/** Name and initials for the club roster (prefilled from onboarding), by the shared rules. */
function JoinForm({
  title,
  initial,
  busy,
  failed,
  onJoin,
}: {
  title: string;
  initial: MemberJoin | null;
  busy: boolean;
  /** Saving the club on this phone failed (said, so a tap never seems to do nothing). */
  failed: boolean;
  onJoin: (profile: MemberJoin) => void;
}) {
  const draft = useProfileDraft({ initial });
  const { profile } = draft;
  return (
    <Screen title={title} description={copy.intro}>
      <ProfileFields draft={draft} />
      <Button
        variant="default"
        size="lg"
        icon={UserPlus}
        label={busy ? copy.joining : copy.join}
        loading={busy}
        disabled={!profile || busy}
        onPress={() => profile && onJoin(profile)}
      />
      {failed ? (
        <Alert variant="destructive" live>
          {copy.saveFailed}
        </Alert>
      ) : null}
    </Screen>
  );
}

const useStyles = makeUiStyles((ui) => ({
  body: { ...uiText('body'), color: ui.colors.foreground },
}));
