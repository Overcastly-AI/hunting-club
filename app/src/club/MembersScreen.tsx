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
import { Alert, Avatar, Button, Input, ListGroup, ListRow } from '../ui';
import { ControlIcon } from '../ui/icon';
import { useClub } from './ClubProvider';
import { clubCopy } from './copy';
import { type MemberActionDone, MemberActionsSheet } from './MemberActionsSheet';
import { type LocalMember, MEMBER_SEARCH_FROM, searchMembers } from './members';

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
  const styles = useStyles();
  const { clubs, loadMembers, signedIn } = useClub();
  const club = clubs.find((c) => c.id === clubId);
  const admin = signedIn && club?.role === 'admin';
  // What the last member action did, said at the top until the next one.
  const [done, setDone] = useState<MemberActionDone | null>(null);
  const [members, setMembers] = useState<LocalMember[] | null>(null);
  const [query, setQuery] = useState('');
  const now = useNow();

  useEffect(() => {
    let live = true;
    void loadMembers(clubId).then((loaded) => live && setMembers(loaded));
    return () => {
      live = false;
    };
    // `done`: a member action went through and its sync saved the roster here.
  }, [clubId, club?.syncedAt, loadMembers, done]);

  const shown = members ? searchMembers(members, query) : [];
  const searchable = (members?.length ?? 0) >= MEMBER_SEARCH_FROM;

  return (
    <Screen title={clubCopy.section.members} {...(club ? { description: club.name } : {})}>
      {done ? (
        <Alert variant="success" title={done.title} live>
          {done.detail ?? ''}
        </Alert>
      ) : null}
      {searchable ? (
        <Input
          value={query}
          onChangeText={setQuery}
          placeholder={copy.search}
          accessibilityLabel={copy.search}
          autoCorrect={false}
          autoCapitalize="words"
          returnKeyType="search"
          clearButtonMode="while-editing"
          trailing={<SearchIcon />}
        />
      ) : null}
      {members === null ? null : members.length === 0 ? (
        <Text style={styles.body}>{copy.empty}</Text>
      ) : shown.length === 0 ? (
        <Text style={styles.body} accessibilityLiveRegion="polite">
          {copy.noMatch(query.trim())}
        </Text>
      ) : (
        <ListGroup title={clubCopy.section.memberCount(shown.length)}>
          {shown.map((member) => (
            <MemberRow
              key={member.userId}
              member={member}
              now={now}
              {...(admin && members
                ? {
                    admin: {
                      clubId,
                      roster: members,
                      onDone: (next: MemberActionDone) => setDone(next),
                      onStart: () => setDone(null),
                    },
                  }
                : {})}
            />
          ))}
        </ListGroup>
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
        {...(admin
          ? {
              chevron: true,
              accessibilityHint: copy.actionsHint,
              onPress: () => {
                admin.onStart();
                setActionsOpen(true);
              },
            }
          : node === undefined
            ? {}
            : {
                chevron: true,
                accessibilityHint: radioCopy.meshSignal.rowHint,
                onPress: () => setSignalOpen(true),
              })}
      />
      {admin && actionsOpen ? (
        <MemberActionsSheet
          clubId={admin.clubId}
          member={member}
          roster={admin.roster}
          {...(node === undefined
            ? {}
            : {
                onSignal: () => {
                  setActionsOpen(false);
                  setSignalOpen(true);
                },
              })}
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
