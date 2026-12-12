import {
  atClubLimit,
  CLUB_SWITCHER,
  CREATE_CLUB,
  checkClubCreate,
  type ClubCreateField,
} from '@huntclub/shared';
import { Check, Info, Plus, ShieldCheck, UserRound } from 'lucide-react-native';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { ProfileFields, useProfileDraft } from '../profile/ProfileFields';
import { makeUiStyles, spacing, uiText, useUiTheme } from '../theme';
import { Alert, Button, ListGroup, ListRow, ListRowIcon, Sheet, TextField } from '../ui';
import { ControlIcon } from '../ui/icon';
import { useClub } from './ClubProvider';
import { clubCopy } from './copy';
import type { LocalClub } from './store';

const copy = clubCopy.section;

/**
 * The club switcher at the top of the Club tab (job A19), the web admin's switcher in rows: with
 * more than one club, each with your role, the one shown ticked; a tap on another shows it, kept
 * on this phone, offline, never touching the radio (Hunt with this club does that). Nothing with
 * one club or none.
 */
export function ClubSwitcher() {
  const { clubs, currentClub, showClub } = useClub();
  if (clubs.length < 2) return null;
  return (
    <ListGroup title={CLUB_SWITCHER.clubs}>
      {clubs.map((club) => (
        <ClubChoiceRow
          key={club.id}
          club={club}
          current={club.id === currentClub?.id}
          onShow={() => void showClub(club.id)}
        />
      ))}
    </ListGroup>
  );
}

/**
 * Create another club, a row of the club account's (the limit is the account's): it opens the
 * create sheet; in its place, the club limit in plain words once this account made as many clubs
 * as one may (CLUBS_PER_USER_MAX). For a signed-in hunter with the club service; with no club
 * yet it reads Create club, the way a first sign-in makes a club in the app (job A02).
 */
export function CreateClubRow() {
  const { clubs, signedIn, cloudAvailable } = useClub();
  const [open, setOpen] = useState(false);
  if (!signedIn || !cloudAvailable) return null;
  // Signed in, the clubs listed are this account's (clubsForAccount): any synced one names it.
  const userId = clubs.find((club) => club.memberUserId)?.memberUserId ?? undefined;
  if (atClubLimit(clubs, userId))
    return (
      <ListRow
        leading={<ListRowIcon icon={Info} />}
        title={CLUB_SWITCHER.limitReached}
        accessibilityLabel={CLUB_SWITCHER.limitReached}
      />
    );
  const title = clubs.length ? CLUB_SWITCHER.createAnother : CREATE_CLUB.action;
  return (
    <>
      <ListRow
        leading={<ListRowIcon icon={Plus} />}
        title={title}
        chevron
        onPress={() => setOpen(true)}
      />
      <CreateClubSheet title={title} visible={open} onClose={() => setOpen(false)} />
    </>
  );
}

/** One of the account's clubs: its name and your role; ticked when shown, else a tap shows it. */
function ClubChoiceRow({
  club,
  current,
  onShow,
}: {
  club: LocalClub;
  current: boolean;
  onShow: () => void;
}) {
  const ui = useUiTheme();
  const role = club.role ? copy.role[club.role] : undefined;
  const spoken = [club.name, role].filter(Boolean).join('. ');
  return (
    <ListRow
      leading={<ListRowIcon icon={club.role === 'admin' ? ShieldCheck : UserRound} />}
      title={club.name}
      detail={role}
      {...(current
        ? {
            trailing: <ControlIcon icon={Check} size={ui.control.icon} color={ui.colors.primary} />,
            accessibilityLabel: `${spoken}, ${CLUB_SWITCHER.current}`,
          }
        : { accessibilityLabel: `${CLUB_SWITCHER.label}: ${spoken}`, onPress: onShow })}
    />
  );
}

/**
 * The create form's state: the club's name and yours (your saved name to start), checked as the
 * club service checks them (checkClubCreate) before it is sent; what to say when refused (no
 * signal, the club limit, try again); `onClose` once made, or on Cancel while nothing is sending.
 */
function useCreateClubForm(onClose: () => void) {
  const { createClub, myProfile } = useClub();
  const draft = useProfileDraft({ initial: myProfile });
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<Partial<Record<ClubCreateField, string>>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const done = () => {
    setName('');
    setProblems({});
    setProblem(null);
    onClose();
  };
  const create = async () => {
    setProblem(null);
    const checked = checkClubCreate({
      name,
      displayName: draft.displayName,
      initials: draft.initials,
    });
    setProblems(checked.ok ? {} : checked.problems);
    if (!checked.ok) return;
    setBusy(true);
    const outcome = await createClub(checked.request);
    setBusy(false);
    if (outcome.status === 'problem') setProblem(outcome.words);
    else done();
  };
  const said = problem ?? problems['admin.displayName'] ?? problems['admin.initials'];
  return { draft, name, setName, busy, nameProblem: problems['club.name'], said, create, done };
}

/**
 * Create another club, in the words of the web admin's create form (CREATE_CLUB). Needs signal:
 * with none, or at the club limit, it says so and stays open. Once made, the new club is the one
 * shown and the radio stays with its club.
 */
function CreateClubSheet(props: { title: string; visible: boolean; onClose: () => void }) {
  const styles = useStyles();
  const form = useCreateClubForm(props.onClose);
  const close = () => !form.busy && form.done();
  return (
    <Sheet
      visible={props.visible}
      title={props.title}
      description={CREATE_CLUB.description}
      onClose={close}
      footer={<CreateActions busy={form.busy} onCreate={form.create} onCancel={close} />}
    >
      <View style={styles.form}>
        <TextField
          label={CREATE_CLUB.clubName}
          value={form.name}
          autoCapitalize="words"
          editable={!form.busy}
          error={form.nameProblem}
          onChangeText={form.setName}
        />
        <ProfileFields
          draft={form.draft}
          nameLabel={CREATE_CLUB.yourName}
          initialsLabel={CREATE_CLUB.yourInitials}
        />
        {form.said ? (
          <Alert variant="warning" live>
            {form.said}
          </Alert>
        ) : null}
        <Text style={styles.note}>{CREATE_CLUB.next(copy.places.billing)}</Text>
      </View>
    </Sheet>
  );
}

/** The create sheet's buttons: Create club (busy while it sends), then Cancel. */
function CreateActions(props: {
  busy: boolean;
  onCreate: () => Promise<void>;
  onCancel: () => void;
}) {
  const styles = useStyles();
  return (
    <View style={styles.actions}>
      <Button
        variant="default"
        icon={Plus}
        label={props.busy ? CREATE_CLUB.busy : CREATE_CLUB.action}
        loading={props.busy}
        onPress={() => void props.onCreate()}
      />
      <Button
        variant="outline"
        label={CREATE_CLUB.cancel}
        disabled={props.busy}
        onPress={props.onCancel}
      />
    </View>
  );
}

const useStyles = makeUiStyles((ui) => ({
  form: { gap: spacing[3] },
  actions: { gap: spacing[2] },
  note: { ...uiText('body'), color: ui.colors['muted-foreground'] },
}));
