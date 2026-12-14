import { MEMBER_ROLE_LABELS } from '@huntclub/shared';
import { Search } from 'lucide-react-native';
import { joinMeta } from '@huntclub/design';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { Screen } from '../components/Screen';
import { useNow } from '../hooks/useNow';
import { radioCopy } from '../radio/copy';
import { meshSignalWords } from '../radio/meshSignal';
import { PersonSignalSheet, SignalIcon, usePersonSignal } from '../radio/ui/PersonSignal';
import { makeUiStyles, spacing, uiText, useUiTheme } from '../theme';
import { Alert, Avatar, Button, Input, ListGroup, ListRow, LiveText } from '../ui';
import { ControlIcon } from '../ui/icon';
import { useClub } from './ClubProvider';
import { clubCopy } from './copy';
import { type MemberActionDone, MemberActionsSheet } from './MemberActionsSheet';
import { type LocalMember, MEMBER_SEARCH_FROM, searchMembers } from './members';
import type { LocalClub } from './store';

const copy = clubCopy.members;

/**
 * A club's roster (Club tab → Members), as last synced to this phone, so it reads the same with
 * no signal: each member's name and role, by name, with a search field once the list is long.
 * Names and roles, and how well your radio hears each member's once it has heard it (a tap opens
 * their signal and Check signal). Never a radio key. For a signed-in club admin a tap on a row
 * opens the member's actions instead (Change role, Edit name, Remove from club, and their
 * signal), which need signal, as on the web Roster; the same on iOS and Android.
 */
export function MembersScreen({ clubId, onDone }: { clubId: string; onDone: () => void }) {
  const { clubs, signedIn } = useClub();
  const club = clubs.find((c) => c.id === clubId);
  const admin = signedIn && club?.role === 'admin';
  // What the last member action did, said at the top until the next one.
  const [done, setDone] = useState<MemberActionDone | null>(null);
  const members = useMembers(clubId, club?.syncedAt, done);
  const [query, setQuery] = useState('');
  const now = useNow();

  const shown = members ? searchMembers(members, query) : [];
  const searchable = (members?.length ?? 0) >= MEMBER_SEARCH_FROM;
  const rowAdmin: RowAdmin | undefined =
    admin && members
      ? {
          clubId,
          roster: members,
          onDone: (next: MemberActionDone) => setDone(next),
          onStart: () => setDone(null),
        }
      : undefined;

  return (
    <Screen title={clubCopy.section.members} {...(club ? { description: club.name } : {})}>
      {done ? (
        <Alert variant="success" title={done.title} live>
          {done.detail ?? ''}
        </Alert>
      ) : null}
      {searchable ? <MemberSearch query={query} onChange={setQuery} /> : null}
      {members === null ? null : (
        <MemberList members={members} shown={shown} query={query} now={now} admin={rowAdmin} />
      )}
      <Button variant="outline" label={copy.done} onPress={onDone} />
    </Screen>
  );
}

/** What an admin's row needs to open the member's actions. */
type RowAdmin = {
  clubId: string;
  roster: readonly LocalMember[];
  onDone: (done: MemberActionDone) => void;
  onStart: () => void;
};

/**
 * A member's name and role; once your radio has heard theirs, how well, with a tap to their
 * signal. A member never heard on this radio (or with no radio known) shows only the role. An
 * admin's tap opens the member's actions (their signal among them).
 */
function MemberRow({ member, now, admin }: { member: LocalMember; now: number; admin?: RowAdmin }) {
  const [signalOpen, setSignalOpen] = useState(false);
  const [actionsOpen, setActionsOpen] = useState(false);
  const { signal } = usePersonSignal(member.nodeId, now);
  const node = signal.kind === 'never' ? undefined : member.nodeId;
  const detail = joinMeta([
    MEMBER_ROLE_LABELS[member.role],
    node === undefined ? null : meshSignalWords(signal).short,
  ]);
  return (
    <>
      <ListRow
        leading={<Avatar initials={member.initials} accessibilityLabel={member.displayName} />}
        title={member.displayName}
        detail={detail}
        accessibilityLabel={`${member.displayName}. ${detail}`}
        {...(node === undefined ? {} : { trailing: <SignalIcon signal={signal} /> })}
        {...rowPress({
          admin,
          heard: node !== undefined,
          openActions: () => setActionsOpen(true),
          openSignal: () => setSignalOpen(true),
        })}
      />
      <MemberSheets
        member={member}
        now={now}
        node={node}
        admin={admin}
        actionsOpen={actionsOpen}
        signalOpen={signalOpen}
        setActionsOpen={setActionsOpen}
        setSignalOpen={setSignalOpen}
      />
    </>
  );
}

/** The rows under the member count; an empty roster or no match says so. */
function MemberList({
  members,
  shown,
  query,
  now,
  admin,
}: {
  members: readonly LocalMember[];
  shown: readonly LocalMember[];
  query: string;
  now: number;
  admin: RowAdmin | undefined;
}) {
  const styles = useStyles();
  return members.length === 0 ? (
    <Text style={styles.body}>{copy.empty}</Text>
  ) : shown.length === 0 ? (
    <LiveText style={styles.body}>{copy.noMatch(query.trim())}</LiveText>
  ) : (
    <ListGroup title={clubCopy.section.memberCount(shown.length)}>
      {shown.map((member) => (
        <MemberRow key={member.userId} member={member} now={now} {...(admin ? { admin } : {})} />
      ))}
    </ListGroup>
  );
}

type MemberSheetsProps = {
  member: LocalMember;
  now: number;
  node: LocalMember['nodeId'] | undefined;
  admin: RowAdmin | undefined;
  actionsOpen: boolean;
  signalOpen: boolean;
  setActionsOpen: (open: boolean) => void;
  setSignalOpen: (open: boolean) => void;
};

/** A member's actions (an admin's) and their signal, each opened from the row. */
function MemberSheets({
  member,
  now,
  node,
  admin,
  actionsOpen,
  signalOpen,
  setActionsOpen,
  setSignalOpen,
}: MemberSheetsProps) {
  // From the member's actions to their signal.
  const actionsToSignal = () => {
    setActionsOpen(false);
    setSignalOpen(true);
  };
  return (
    <>
      {admin && actionsOpen ? (
        <MemberActionsSheet
          clubId={admin.clubId}
          member={member}
          roster={admin.roster}
          {...(node === undefined ? {} : { onSignal: actionsToSignal })}
          onDone={(done) => {
            setActionsOpen(false);
            admin.onDone(done);
          }}
          onClose={() => setActionsOpen(false)}
        />
      ) : null}
      {signalOpen && node !== undefined ? (
        <PersonSignalSheet
          node={node}
          name={member.displayName}
          now={now}
          visible
          onClose={() => setSignalOpen(false)}
        />
      ) : null}
    </>
  );
}

/** The roster as last synced to this phone, loaded again after each sync or member action. */
function useMembers(
  clubId: string,
  syncedAt: LocalClub['syncedAt'] | undefined,
  done: MemberActionDone | null,
): LocalMember[] | null {
  const { loadMembers } = useClub();
  const [members, setMembers] = useState<LocalMember[] | null>(null);
  useEffect(() => {
    let live = true;
    void loadMembers(clubId).then((loaded) => live && setMembers(loaded));
    return () => {
      live = false;
    };
    // `done`: a member action went through and its sync saved the roster here.
  }, [clubId, syncedAt, loadMembers, done]);
  return members;
}

/** The search field, once the roster is long (MEMBER_SEARCH_FROM). */
function MemberSearch({ query, onChange }: { query: string; onChange: (query: string) => void }) {
  return (
    <Input
      value={query}
      onChangeText={onChange}
      placeholder={copy.search}
      accessibilityLabel={copy.search}
      autoCorrect={false}
      autoCapitalize="words"
      returnKeyType="search"
      clearButtonMode="while-editing"
      trailing={<SearchIcon />}
    />
  );
}

/**
 * What a tap on a member's row does: an admin's opens the member's actions; otherwise, once your
 * radio has heard theirs, their signal; else nothing.
 */
function rowPress({
  admin,
  heard,
  openActions,
  openSignal,
}: {
  admin: RowAdmin | undefined;
  heard: boolean;
  openActions: () => void;
  openSignal: () => void;
}) {
  if (admin)
    return {
      chevron: true,
      accessibilityHint: copy.actionsHint,
      onPress: () => {
        admin.onStart();
        openActions();
      },
    };
  if (!heard) return {};
  return { chevron: true, accessibilityHint: radioCopy.meshSignal.rowHint, onPress: openSignal };
}

function SearchIcon() {
  const ui = useUiTheme();
  return (
    <View style={useStyles().icon} importantForAccessibility="no" accessibilityElementsHidden>
      <ControlIcon icon={Search} size={ui.control.icon} color={ui.colors['muted-foreground']} />
    </View>
  );
}

const useStyles = makeUiStyles((ui) => ({
  body: { ...uiText('body'), color: ui.colors['muted-foreground'] },
  icon: { paddingLeft: spacing[2] },
}));
