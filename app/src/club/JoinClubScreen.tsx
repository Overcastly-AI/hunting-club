import { decodeJoinUrl } from '@huntclub/mesh';
import type { MemberJoin } from '@huntclub/shared';
import { router } from 'expo-router';
import { LogIn, UserPlus } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Text } from 'react-native';

import { JoinConfirmation } from '../components/JoinConfirmation';
import { Screen } from '../components/Screen';
import { joinCodeKind } from '../party/codeKind';
import { ProfileFields, useProfileDraft } from '../profile/ProfileFields';
import { useClub } from './ClubProvider';
import { clubCopy } from './copy';
import { SIGN_IN_ROUTE } from './routes';
import type { ClubCodeCheck } from './sync';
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

/**
 * The code read against the clubs saved here (null until read, or for a code that is not a club's).
 * A saved club goes by its saved name, never the name a code claims.
 */
function useClubCodeCheck(url: string | null): ClubCodeCheck | null {
  const { checkCode } = useClub();
  const [check, setCheck] = useState<{ url: string; check: ClubCodeCheck } | null>(null);
  useEffect(() => {
    if (!url || joinCodeKind(url) !== 'club') return;
    let current = true;
    void checkCode(url)
      // Unread (the keystore failed): the join itself still holds a changed code back.
      .catch((): ClubCodeCheck => ({ savedName: null, codeChanged: false }))
      .then((result) => current && setCheck({ url, check: result }));
    return () => {
      current = false;
    };
  }, [checkCode, url]);
  return check?.url === url ? check.check : null;
}

/** Opened by a Club QR code (huntclub://join?…&club=…&invite=…). Works offline. */
export function JoinClubScreen({ url, onDone }: { url: string | null; onDone: () => void }) {
  const { join, myProfile } = useClub();
  /** The club joined from this code, once saved on the phone. */
  const [joined, setJoined] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  /** The hunter chose to use a code that differs from the one saved for its club. */
  const [useChanged, setUseChanged] = useState(false);
  const check = useClubCodeCheck(url);
  const kind = joinCodeKind(url);
  const title = check?.savedName ? copy.titleFor(check.savedName) : joinTitle(url);

  if (kind !== 'club' || !url) return <NotAClubCode title={title} kind={kind} onDone={onDone} />;
  if (joined) {
    return <Joined title={title} clubId={joined} held={!!check?.codeChanged} onDone={onDone} />;
  }
  if (check?.codeChanged && !useChanged) {
    return (
      <Screen title={title}>
        <JoinConfirmation
          warning={copy.codeChanged(check.savedName)}
          body={copy.codeChangedBody}
          joinLabel={copy.useCode}
          onJoin={() => setUseChanged(true)}
          onCancel={onDone}
        />
      </Screen>
    );
  }
  // Remount when the onboarding profile arrives so it prefills the fields.
  return (
    <JoinForm
      key={myProfile ? 'profile' : 'empty'}
      title={title}
      initial={myProfile}
      // Not before the code is read against the clubs here (a changed one is asked first).
      ready={check !== null}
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

/** A code that is a party's, or not one of ours. */
function NotAClubCode({
  title,
  kind,
  onDone,
}: {
  title: string;
  kind: ReturnType<typeof joinCodeKind>;
  onDone: () => void;
}) {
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

/** Joined on this phone: what is left (sign in), or a refused invite. */
function Joined({
  title,
  clubId,
  held,
  onDone,
}: {
  title: string;
  clubId: string;
  /** A changed code, held until the club confirms it: the radio has not changed yet. */
  held: boolean;
  onDone: () => void;
}) {
  const { signedIn, cloudAvailable, inviteRefusals } = useClub();
  const styles = useStyles();
  // One main action: finish joining when sign-in is possible, otherwise Done.
  const canSignIn = !signedIn && cloudAvailable;
  const refusal = signedIn ? inviteRefusals[clubId] : undefined;
  return (
    <Screen title={title}>
      <Alert variant="success">{held ? copy.codeHeld : copy.joined}</Alert>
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

/** Name and initials for the club roster (prefilled from onboarding), by the shared rules. */
function JoinForm({
  title,
  initial,
  ready,
  busy,
  failed,
  onJoin,
}: {
  title: string;
  initial: MemberJoin | null;
  ready: boolean;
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
        disabled={!profile || busy || !ready}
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
