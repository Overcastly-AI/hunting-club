import { MEMBER_ROLE_LABELS } from '@huntclub/shared';
import { Search } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { Screen } from '../components/Screen';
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
 * Names and roles only: never a radio key.
 */
export function MembersScreen({ clubId, onDone }: { clubId: string; onDone: () => void }) {
  const styles = useStyles();
  const { clubs, loadMembers } = useClub();
  const club = clubs.find((c) => c.id === clubId);
  const [members, setMembers] = useState<LocalMember[] | null>(null);
  const [query, setQuery] = useState('');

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
            <MemberRow key={member.userId} member={member} />
          ))}
        </ListGroup>
      )}
      <Button variant="outline" label={copy.done} onPress={onDone} />
    </Screen>
  );
}

function MemberRow({ member }: { member: LocalMember }) {
  const role = MEMBER_ROLE_LABELS[member.role];
  return (
    <ListRow
      leading={<Avatar initials={member.initials} accessibilityLabel={member.displayName} />}
      title={member.displayName}
      detail={role}
      accessibilityLabel={`${member.displayName}. ${role}`}
    />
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
