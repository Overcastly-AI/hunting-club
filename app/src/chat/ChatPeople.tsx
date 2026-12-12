import { formatClockTime } from '@huntclub/shared';
import { UserRound, Users } from 'lucide-react-native';
import { FlatList, ScrollView, View } from 'react-native';

import { tabAccessibilityLabel } from '../navigation/tabs';
import { Button, Empty, ListGroup, ListRow, ListRowIcon } from '../ui';
import { useChatStyles } from './chatStyles';
import { UnreadCount } from './components';
import { directConversation, directPeer, type ConversationKey } from './model';
import type { UnreadConversation } from './unread';

/** The Direct list: people with unread first, each with how many; a tap opens their thread. */
export function PeopleList({
  people,
  unread,
  nameOf: name,
  onOpenAt,
  onOpen,
}: {
  people: readonly number[];
  unread: readonly UnreadConversation[];
  nameOf: (node: number) => string;
  onOpenAt: (choice: UnreadConversation) => void;
  onOpen: (node: number) => void;
}) {
  const styles = useChatStyles();
  return (
    <FlatList
      contentContainerStyle={styles.list}
      data={people}
      keyExtractor={(n) => String(n)}
      ListEmptyComponent={
        <Empty icon={Users} title="Nobody to message yet">
          People appear once your radio hears them.
        </Empty>
      }
      renderItem={({ item: node }) => {
        const first = unread.find((u) => u.conversation === directConversation(node));
        const count = first?.count ?? 0;
        return (
          <View style={styles.person}>
            <View style={styles.flexRow}>
              <Button
                variant="outline"
                icon={UserRound}
                label={name(node)}
                spoken={tabAccessibilityLabel(name(node), count)}
                onPress={() => (first ? onOpenAt(first) : onOpen(node))}
              />
            </View>
            <UnreadCount count={count} />
          </View>
        );
      }}
    />
  );
}

/**
 * Conversations with unread, oldest unread first, to pick from (the Chat tab tapped with unread
 * in more than one): each its name, when its first unread came and how many. A tap opens it at
 * its first unread message.
 */
export function UnreadPick({
  choices,
  nameOf: name,
  onOpen,
}: {
  choices: readonly UnreadConversation[];
  nameOf: (key: ConversationKey) => string;
  onOpen: (choice: UnreadConversation) => void;
}) {
  const styles = useChatStyles();
  return (
    <ScrollView style={styles.flex} contentContainerStyle={styles.list}>
      <ListGroup title={UNREAD_PICK_TITLE}>
        {choices.map((u) => (
          <ListRow
            key={u.conversation}
            leading={
              <ListRowIcon icon={directPeer(u.conversation) === undefined ? Users : UserRound} />
            }
            title={name(u.conversation)}
            detail={`First at ${formatClockTime(new Date(u.firstAt))}`}
            trailing={<UnreadCount count={u.count} />}
            accessibilityLabel={tabAccessibilityLabel(name(u.conversation), u.count)}
            chevron
            onPress={() => onOpen(u)}
          />
        ))}
      </ListGroup>
    </ScrollView>
  );
}

/** The unread pick's heading. */
export const UNREAD_PICK_TITLE = 'Unread';
