import { joinMeta, UI_BORDER_WIDTH } from '@huntclub/design';
import { router } from 'expo-router';
import { formatClockTime } from '@huntclub/shared';
import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  ChevronLeft,
  LocateFixed,
  MapPin,
  MapPinned,
  MessagesSquare,
  Pentagon,
  Spline,
  UserRound,
  Users,
} from 'lucide-react-native';
import { SharedShapeKind } from '@huntclub/mesh';

import { MapStrip } from '../map/components/MapStrip';
import { radioCopy } from '../radio/copy';
import { PartyRadioContext } from '../party/PartyRadio';
import { usePartyView } from '../party/usePartyView';
import { NeedsRadio } from '../radio/ui/NeedsRadio';
import { makeUiStyles, sizes, spacing, uiText } from '../theme';
import { ChatRadioContext, ChatSendError, nameOf, retryChat, sendChat } from './ChatRadio';
import { chatStore, useChatItems } from './chatStore';
import {
  Composer,
  MessageBubble,
  QuickReplies,
  ShapeBubble,
  SystemCard,
  UnreadCount,
} from './components';
import { shapeOverlay } from './shapeOverlay';
import { shapeCopy } from './shapes';
import {
  SEGMENT_LABELS,
  chatSegments,
  conversationItems,
  conversationSegment,
  directConversation,
  directPeer,
  directPeers,
  groupConversation,
  type ChatItem,
  type ChatSegment,
  type ConversationKey,
  type TrackedItem,
} from './model';
import { unreadTarget, useUnreadList, type UnreadConversation } from './unread';
import { tabAccessibilityLabel } from '../navigation/tabs';
import {
  Alert,
  Button,
  Empty,
  ListGroup,
  ListRow,
  ListRowIcon,
  Tabs,
  TabsList,
  TabsTrigger,
} from '../ui';

/** The composer's placeholder: who the message goes to. */
export function composerPlaceholder(segment: ChatSegment, peerName: string | null): string {
  if (segment === 'club') return 'Message the club';
  if (segment === 'party') return 'Message your party';
  return peerName ? `Message ${peerName}` : 'Message';
}

/** How long a message opened at (the first unread, a notice's) stays marked. */
export const MARK_MS = 3000;
/** A scroll to a message not laid out yet tries again after this. */
const MARK_RETRY_MS = 100;

/**
 * Where the Chat tab opens: a direct thread, and whether its Share on map menu is open (the
 * dev-only screenshot mode), or a group conversation (a tapped notification, the first unread),
 * either one scrolled to the message `focus` and marked; or the pick between conversations with
 * unread.
 */
export type ChatOpening =
  | { peer: number; attaching: boolean; focus?: string }
  | { group: 'club' | 'party'; focus?: string }
  | { pick: true };

/** The opening for a conversation, at one message (a tapped notification, the first unread). */
export function openingFor(conversation: ConversationKey, focus?: string): ChatOpening {
  const peer = directPeer(conversation);
  const at = focus === undefined ? {} : { focus };
  return peer === undefined
    ? { group: conversationSegment(conversation) === 'club' ? 'club' : 'party', ...at }
    : { peer, attaching: false, ...at };
}

/** Scrolls the inverted thread so message `index` (0 = newest) sits mid-screen. */
const scrollToMessage = (list: FlatList<ChatItem> | null, index: number) =>
  list?.scrollToIndex({ index, viewPosition: 0.5, animated: true });

const openingPeer = (opening: ChatOpening) => ('peer' in opening ? opening.peer : null);
const openingAttaching = (opening: ChatOpening) => 'attaching' in opening && opening.attaching;
const openingFocus = (opening: ChatOpening) => ('focus' in opening ? opening.focus : undefined);
const openingPick = (opening: ChatOpening) => 'pick' in opening;

type Props = {
  opening?: ChatOpening;
  /** The conversation on screen (null: the Direct list), as it changes. */
  onShow?: (conversation: ConversationKey | null) => void;
};

/** Chat tab: Whole club (clubs), Party and Direct, with a strip of the map above the thread. */
export function ChatScreen({ opening, onShow }: Props = {}) {
  const styles = useStyles();
  const radio = useContext(ChatRadioContext);
  const items = useChatItems();
  const party = usePartyView(useContext(PartyRadioContext));
  const segments = chatSegments(radio?.audience === 'club', party !== null);
  const unread = useUnreadList();
  /** The segment an opening shows: a group this phone has, Direct, or (a pick) the first. */
  const segmentOf = (o: ChatOpening): ChatSegment =>
    'group' in o
      ? segments.includes(o.group)
        ? o.group
        : segments[0]!
      : 'peer' in o
        ? 'direct'
        : segments[0]!;
  const [chosen, setSegment] = useState<ChatSegment>(opening ? segmentOf(opening) : segments[0]!);
  // A segment that went away (the club's party ended) falls back to the first one.
  const segment = segments.includes(chosen) ? chosen : segments[0]!;
  const [peer, setPeer] = useState<number | null>(opening ? openingPeer(opening) : null);
  const [attaching, setAttaching] = useState(opening ? openingAttaching(opening) : false);
  // The message to scroll to and mark (once), and whether the unread pick is up.
  const [focus, setFocus] = useState(opening ? openingFocus(opening) : undefined);
  const [picking, setPicking] = useState(opening ? openingPick(opening) : false);
  const [draft, setDraft] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  // A new opening applies, during render (no effect round trip): the tab stays mounted.
  const [lastOpening, setLastOpening] = useState(opening);
  if (opening !== lastOpening) {
    setLastOpening(opening);
    if (opening) {
      setSegment(segmentOf(opening));
      setPeer(openingPeer(opening));
      setAttaching(openingAttaching(opening));
      setFocus(openingFocus(opening));
      setPicking(openingPick(opening));
    }
  }
  // The pick (oldest unread first) shows while some conversation still has unread; else Chat.
  const pick = picking && unread.length > 0 ? unread : null;

  /** Opens a conversation at a message (a pick, or a segment's first unread). */
  const openAt = (key: ConversationKey, message: string) => {
    setPicking(false);
    setSegment(conversationSegment(key));
    setPeer(directPeer(key) ?? null);
    setAttaching(false);
    setFocus(message);
  };
  /**
   * A segment tapped: its first unread message when one conversation in it has unread; the
   * Direct list (unread first, with counts) when several people do; else as it was left.
   */
  const chooseSegment = (s: ChatSegment) => {
    const target = unreadTarget(unread, (c) => conversationSegment(c) === s);
    if (target.kind === 'open') return openAt(target.conversation, target.message);
    setPicking(false);
    setSegment(s);
    setPeer(null);
    setFocus(undefined);
  };

  const conversation: ConversationKey | null =
    pick !== null
      ? null
      : segment !== 'direct'
        ? groupConversation(segment)
        : peer === null
          ? null
          : directConversation(peer);
  useEffect(() => onShow?.(conversation), [onShow, conversation]);
  // A direct message needs the other radio's node info on ours (firmware 2.5+ will not send one
  // without it): opening a thread with a radio ours has not met yet asks for it straight away.
  useEffect(() => {
    if (radio && peer !== null && !radio.client.hasPublicKey(peer)) {
      radio.client.requestNodeInfo(peer);
    }
  }, [radio, peer]);
  const shown = useMemo(
    () => (conversation ? conversationItems(items, conversation).reverse() : []),
    [items, conversation],
  );

  // Scroll to the message opened at and mark it for a moment. The thread is inverted (newest
  // at index 0); it may not be laid out yet, so a failed scroll goes near it and tries again.
  const thread = useRef<FlatList<ChatItem>>(null);
  const [marked, setMarked] = useState<{ id: string; index: number } | undefined>(undefined);
  // Once the message is here (history can load after the opening), during render as above.
  const focusIndex = focus === undefined ? -1 : shown.findIndex((i) => i.id === focus);
  if (focus !== undefined && focusIndex >= 0) {
    setFocus(undefined);
    setMarked({ id: focus, index: focusIndex });
  }
  useEffect(() => {
    if (marked === undefined) return;
    // After this render's layout.
    const scroll = setTimeout(() => scrollToMessage(thread.current, marked.index));
    const unmark = setTimeout(() => setMarked(undefined), MARK_MS);
    return () => {
      clearTimeout(scroll);
      clearTimeout(unmark);
    };
  }, [marked]);

  const send = (text: string) => {
    if (!radio || !conversation) return;
    try {
      sendChat(radio, chatStore, conversation, text);
      setProblem(null);
      if (text === draft) setDraft('');
    } catch (error) {
      setProblem(
        error instanceof ChatSendError
          ? error.message
          : 'Your radio didn’t take the message. Try again.',
      );
    }
  };

  const retry = (item: TrackedItem) => {
    if (!radio) return;
    try {
      retryChat(radio, chatStore, item);
      setProblem(null);
    } catch {
      setProblem('Your radio didn’t take the message. Try again.');
    }
  };

  /** A person's name, or their radio's id before ours knows the name. */
  const personName = (node: number) => (radio ? nameOf(radio, node) : `!${node.toString(16)}`);
  /** A conversation's name in the unread pick: its segment, or the person. */
  const conversationName = (key: ConversationKey) => {
    const node = directPeer(key);
    return node === undefined ? SEGMENT_LABELS[conversationSegment(key)] : personName(node);
  };
  const peerName = peer === null ? '' : personName(peer);
  const unreadIn = (s: ChatSegment) =>
    unread.reduce((sum, u) => sum + (conversationSegment(u.conversation) === s ? u.count : 0), 0);

  /** Opens the composer that drops or draws a shape for this conversation. */
  const compose = (kind: SharedShapeKind, here = false) => {
    if (peer === null) return;
    setAttaching(false);
    router.push({
      pathname: '/share-shape',
      params: { peer: String(peer), kind: String(kind), ...(here ? { here: '1' } : {}) },
    });
  };
  /** This conversation's shapes on the Map tab, fitted to the one tapped, until Hide. */
  const showOnMap = (id: string) => {
    if (!conversation) return;
    shapeOverlay.show({ conversation, name: peerName, focus: id });
    router.navigate('/');
  };

  // People with unread first (oldest unread first), then the rest as before.
  const people = [
    ...new Set([
      ...unread.flatMap((u) => directPeer(u.conversation) ?? []),
      ...directPeers(items).map((p) => p.node),
      ...(radio ? [...radio.client.nodes.keys()].filter((n) => n !== radio.client.myNodeNum) : []),
    ]),
  ];

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.header}>
          <Text accessibilityRole="header" style={styles.title}>
            Chat
          </Text>
          <Tabs value={segment} onValueChange={chooseSegment}>
            <TabsList style={styles.stretch}>
              {segments.map((s) => (
                <TabsTrigger
                  key={s}
                  value={s}
                  label={SEGMENT_LABELS[s]}
                  spoken={tabAccessibilityLabel(SEGMENT_LABELS[s], unreadIn(s))}
                  badge={<UnreadCount count={unreadIn(s)} />}
                />
              ))}
            </TabsList>
          </Tabs>
          {!radio ? <NeedsRadio reason={radioCopy.needsRadio.chat} /> : null}
        </View>
        <MapStrip height={sizes.chatMapStrip} onPress={() => router.navigate('/')} />

        {pick ? (
          <UnreadPick
            choices={pick}
            nameOf={conversationName}
            onOpen={(u) => openAt(u.conversation, u.firstId)}
          />
        ) : segment === 'direct' && peer === null ? (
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
                      label={personName(node)}
                      spoken={tabAccessibilityLabel(personName(node), count)}
                      onPress={() =>
                        first ? openAt(first.conversation, first.firstId) : setPeer(node)
                      }
                    />
                  </View>
                  <UnreadCount count={count} />
                </View>
              );
            }}
          />
        ) : (
          <>
            {segment === 'direct' && peer !== null ? (
              <View style={styles.header}>
                <Button
                  variant="ghost"
                  icon={ChevronLeft}
                  label={joinMeta(['Back to people', radio ? nameOf(radio, peer) : null])}
                  onPress={() => {
                    setPeer(null);
                    setAttaching(false);
                    setFocus(undefined);
                  }}
                />
              </View>
            ) : null}
            <FlatList
              ref={thread}
              inverted
              style={styles.flex}
              onScrollToIndexFailed={({ index, averageItemLength }) => {
                // Not laid out that far yet: go near it, then to it.
                thread.current?.scrollToOffset({ offset: index * averageItemLength });
                setTimeout(() => scrollToMessage(thread.current, index), MARK_RETRY_MS);
              }}
              contentContainerStyle={styles.list}
              data={shown}
              keyExtractor={(item) => item.id}
              ListEmptyComponent={
                // The list is inverted, so its empty slot is drawn upside down without this.
                <View style={styles.inverted}>
                  <Empty icon={MessagesSquare} title="No messages yet">
                    Texts, check-ins and shared harvests show up here. They travel over the radio,
                    no cell service needed.
                  </Empty>
                </View>
              }
              renderItem={({ item }) => (
                <View
                  testID={item.id === marked?.id ? 'chat-marked' : undefined}
                  style={item.id === marked?.id ? styles.marked : undefined}
                >
                  {item.kind === 'text' ? (
                    <MessageBubble item={item} onRetry={() => retry(item)} />
                  ) : item.kind === 'shape' ? (
                    <ShapeBubble
                      item={item}
                      onShow={() => showOnMap(item.id)}
                      onRetry={() => retry(item)}
                    />
                  ) : (
                    <SystemCard item={item} />
                  )}
                </View>
              )}
            />
            <View style={styles.footer}>
              {segment === 'direct' && peer !== null ? (
                <View style={styles.attach}>
                  <Button
                    variant="outline"
                    icon={MapPinned}
                    label={shapeCopy.attach}
                    spoken={shapeCopy.attachSpoken(peerName)}
                    onPress={() => setAttaching((open) => !open)}
                    disabled={!radio}
                  />
                  {attaching ? (
                    <View
                      style={styles.attachMenu}
                      accessibilityRole="menu"
                      accessibilityLabel={shapeCopy.attachSpoken(peerName)}
                    >
                      <Button
                        variant="ghost"
                        icon={LocateFixed}
                        label={shapeCopy.pinHere}
                        onPress={() => compose(SharedShapeKind.Pin, true)}
                      />
                      <Button
                        variant="ghost"
                        icon={MapPin}
                        label={shapeCopy.pinOnMap}
                        onPress={() => compose(SharedShapeKind.Pin)}
                      />
                      <Button
                        variant="ghost"
                        icon={Spline}
                        label={shapeCopy.line}
                        onPress={() => compose(SharedShapeKind.Line)}
                      />
                      <Button
                        variant="ghost"
                        icon={Pentagon}
                        label={shapeCopy.area}
                        onPress={() => compose(SharedShapeKind.Area)}
                      />
                    </View>
                  ) : null}
                </View>
              ) : null}
              <QuickReplies onSend={send} disabled={!radio} />
              <Composer
                placeholder={composerPlaceholder(
                  segment,
                  radio && peer !== null ? nameOf(radio, peer) : null,
                )}
                value={draft}
                onChange={setDraft}
                onSend={() => send(draft)}
                disabled={!radio}
                direct={conversation !== null && directPeer(conversation) !== undefined}
              />
              {problem ? (
                <Alert variant="warning" live>
                  {problem}
                </Alert>
              ) : null}
            </View>
          </>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** The thread's side padding, and the marked message's edge in it (px). */
const LIST_PAD = spacing.sm + spacing.xs;
const MARK_EDGE = 3;

const useStyles = makeUiStyles((ui) => ({
  safe: { flex: 1, backgroundColor: ui.colors.card },
  // The thread sits in the deepest tone, between the plate header and the plate composer.
  flex: { flex: 1, backgroundColor: ui.colors.background },
  header: {
    paddingHorizontal: spacing.sm + spacing.xs,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm + spacing.xs / 2,
    gap: spacing.sm,
    backgroundColor: ui.colors.card,
  },
  title: { ...uiText('pageTitle'), color: ui.colors.foreground },
  stretch: { alignSelf: 'stretch' },
  person: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flexRow: { flex: 1 },
  // The message opened at: a blaze edge at the screen's left for a moment, like a blaze on a
  // tree (orange marks "this one").
  marked: {
    borderLeftWidth: MARK_EDGE,
    borderColor: ui.colors.primary,
    // Out in the list's side padding, so the message itself stays where it was.
    marginLeft: -LIST_PAD,
    paddingLeft: LIST_PAD - MARK_EDGE,
  },
  list: { padding: LIST_PAD, gap: spacing.sm, flexGrow: 1 },
  inverted: { transform: [{ scaleY: -1 }] },
  attach: { gap: spacing.xs, alignItems: 'flex-start' },
  attachMenu: { alignSelf: 'stretch', gap: spacing.xs },
  footer: {
    padding: spacing.sm + spacing.xs,
    gap: spacing.sm,
    borderTopWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors.border,
    backgroundColor: ui.colors.card,
  },
}));

/**
 * Conversations with unread, oldest unread first, to pick from (the Chat tab tapped with unread
 * in more than one): each its name, when its first unread came and how many. A tap opens it at
 * its first unread message.
 */
function UnreadPick({
  choices,
  nameOf: name,
  onOpen,
}: {
  choices: readonly UnreadConversation[];
  nameOf: (key: ConversationKey) => string;
  onOpen: (choice: UnreadConversation) => void;
}) {
  const styles = useStyles();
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
