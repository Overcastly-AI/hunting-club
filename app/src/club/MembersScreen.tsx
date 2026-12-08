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
import { Avatar, Button, Input, ListGroup, ListRow } from '../ui';
import { ControlIcon } from '../ui/icon';
import { useClub } from './ClubProvider';
import { clubCopy } from './copy';
import { type LocalMember, MEMBER_SEARCH_FROM, searchMembers } from './members';

const copy = clubCopy.members;

/**
 * A club's roster (Club tab → Members), as last synced to this phone, so it reads the same with
 * no signal: each member's name and role, by name, with a search field once the list is long.
 * Names and roles, and how well your radio hears each member's once it has heard it (a tap opens
 * their signal and Check signal). Never a radio key.
 */
export function MembersScreen({ clubId, onDone }: { clubId: string; onDone: () => void }) {
  const styles = useStyles();
  const { clubs, loadMembers } = useClub();
  const club = clubs.find((c) => c.id === clubId);
  const [members, setMembers] = useState<LocalMember[] | null>(null);
  const [query, setQuery] = useState('');
  const now = useNow();

  useEffect(() => {
    let live = true;
    void loadMembers(clubId).then((loaded) => live && setMembers(loaded));
    return () => {
      live = false;
    };
  }, [clubId, club?.syncedAt, loadMembers]);

  const shown = members ? searchMembers(members, query) : [];
  const searchable = (members?.length ?? 0) >= MEMBER_SEARCH_FROM;

  return (
    <Screen title={clubCopy.section.members} {...(club ? { description: club.name } : {})}>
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
            <MemberRow key={member.userId} member={member} now={now} />
          ))}
        </ListGroup>
      )}
      <Button variant="outline" label={copy.done} onPress={onDone} />
    </Screen>
  );
}

/**
 * A member's name and role; once your radio has heard theirs, how well, with a tap to their
 * signal. A member never heard on this radio (or with no radio known) shows only the role.
 */
function MemberRow({ member, now }: { member: LocalMember; now: number }) {
  const [signalOpen, setSignalOpen] = useState(false);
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
        {...(node === undefined
          ? {}
          : {
              trailing: <SignalIcon signal={signal} />,
              chevron: true,
              accessibilityHint: radioCopy.meshSignal.rowHint,
              onPress: () => setSignalOpen(true),
            })}
      />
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
