import { joinMeta } from '@huntclub/design';
import { router } from 'expo-router';
import { useContext, useEffect } from 'react';
import { KeyboardAvoidingView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronLeft } from 'lucide-react-native';
import { SharedShapeKind } from '@huntclub/mesh';

import { MapStrip } from '../map/components/MapStrip';
import { radioCopy } from '../radio/copy';
import { PartyRadioContext } from '../party/PartyRadio';
import { usePartyView } from '../party/usePartyView';
import { NeedsRadio } from '../radio/ui/NeedsRadio';
import { sizes } from '../theme';
import { ChatRadioContext, nameOf, type ChatRadio } from './ChatRadio';
import { PeopleList, UnreadPick } from './ChatPeople';
import { useChatStyles } from './chatStyles';
import { useChatItems } from './chatStore';
import { AttachMenu, ChatFooterSend, ThreadList } from './ChatThread';
import { UnreadCount } from './components';
import { shapeOverlay } from './shapeOverlay';
import {
  SEGMENT_LABELS,
  chatSegments,
  conversationSegment,
  directPeer,
  directPeers,
  type ChatItem,
  type ChatSegment,
  type ConversationKey,
} from './model';
import type { ChatOpening } from './opening';
import { useUnreadList, type UnreadConversation } from './unread';
import { useChatNavigation } from './useChatNavigation';
import { useChatConversation } from './useChatThread';
import { tabAccessibilityLabel } from '../navigation/tabs';
import { Button, keyboardAvoidingBehavior, Tabs, TabsList, TabsTrigger } from '../ui';

export { UNREAD_PICK_TITLE } from './ChatPeople';
export { openingFor, type ChatOpening } from './opening';
export { MARK_MS } from './useChatThread';

/** The composer's placeholder: who the message goes to. */
export function composerPlaceholder(segment: ChatSegment, peerName: string | null): string {
  if (segment === 'club') return 'Message the club';
  if (segment === 'party') return 'Message your party';
  return peerName ? `Message ${peerName}` : 'Message';
}

type Props = {
  opening?: ChatOpening;
  /** The conversation on screen (null: the Direct list), as it changes. */
  onShow?: (conversation: ConversationKey | null) => void;
};

/** A person's name, or their radio's id before ours knows the name. */
const personNameOf = (radio: ChatRadio | null) => (node: number) =>
  radio ? nameOf(radio, node) : `!${node.toString(16)}`;

/** Chat tab: Whole club (clubs), Party and Direct, with a strip of the map above the thread. */
export function ChatScreen({ opening, onShow }: Props = {}) {
  const styles = useChatStyles();
  const radio = useContext(ChatRadioContext);
  const items = useChatItems();
  const party = usePartyView(useContext(PartyRadioContext));
  const segments = chatSegments(radio?.audience === 'club', party !== null);
  const unread = useUnreadList();
  const nav = useChatNavigation(opening, segments, unread);
  const { segment, peer, pick, conversation } = nav;
  useEffect(() => onShow?.(conversation), [onShow, conversation]);
  // A direct message needs the other radio's node info on ours (firmware 2.5+ will not send one
  // without it): opening a thread with a radio ours has not met yet asks for it straight away.
  useEffect(() => {
    if (radio && peer !== null && !radio.client.hasPublicKey(peer)) {
      radio.client.requestNodeInfo(peer);
    }
  }, [radio, peer]);
  const convo = useChatConversation(radio, items, nav);
  const personName = personNameOf(radio);
  /** A conversation's name in the unread pick: its segment, or the person. */
  const conversationName = (key: ConversationKey) => {
    const node = directPeer(key);
    return node === undefined ? SEGMENT_LABELS[conversationSegment(key)] : personName(node);
  };
  const openAtFirst = (u: UnreadConversation) => nav.openAt(u.conversation, u.firstId);
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <KeyboardAvoidingView style={styles.flex} behavior={keyboardAvoidingBehavior()}>
        <ChatHeader {...{ segments, segment, unread, radio }} onChoose={nav.chooseSegment} />
        <MapStrip height={sizes.chatMapStrip} onPress={() => router.navigate('/')} />
        {pick ? (
          <UnreadPick choices={pick} nameOf={conversationName} onOpen={openAtFirst} />
        ) : segment === 'direct' && peer === null ? (
          <PeopleList
            people={peopleOf(unread, items, radio)}
            unread={unread}
            nameOf={personName}
            onOpenAt={openAtFirst}
            onOpen={nav.setPeer}
          />
        ) : (
          <ChatConversation nav={nav} radio={radio} convo={convo} />
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** People with unread first (oldest unread first), then the rest as before. */
function peopleOf(
  unread: readonly UnreadConversation[],
  items: readonly ChatItem[],
  radio: ChatRadio | null,
): number[] {
  return [
    ...new Set([
      ...unread.flatMap((u) => directPeer(u.conversation) ?? []),
      ...directPeers(items).map((p) => p.node),
      ...(radio ? [...radio.client.nodes.keys()].filter((n) => n !== radio.client.myNodeNum) : []),
    ]),
  ];
}

/** The tab's title, its segments (each with its unread count), and Needs a radio. */
function ChatHeader({
  segments,
  segment,
  unread,
  radio,
  onChoose,
}: {
  segments: readonly ChatSegment[];
  segment: ChatSegment;
  unread: readonly UnreadConversation[];
  radio: ChatRadio | null;
  onChoose: (segment: ChatSegment) => void;
}) {
  const styles = useChatStyles();
  const unreadIn = (s: ChatSegment) =>
    unread.reduce((sum, u) => sum + (conversationSegment(u.conversation) === s ? u.count : 0), 0);
  return (
    <View style={styles.header}>
      <Text accessibilityRole="header" style={styles.title}>
        Chat
      </Text>
      <Tabs value={segment} onValueChange={onChoose}>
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
  );
}

type Navigation = ReturnType<typeof useChatNavigation>;

/** A conversation open: Back to people (Direct), its thread, and the composer under it. */
function ChatConversation({
  nav,
  radio,
  convo,
}: {
  nav: Navigation;
  radio: ChatRadio | null;
  convo: ReturnType<typeof useChatConversation>;
}) {
  const styles = useChatStyles();
  const { segment, peer, conversation } = nav;
  const { shown, thread, markedId, sending } = convo;
  const peerName = peer === null ? '' : personNameOf(radio)(peer);
  /** This conversation's shapes on the Map tab, fitted to the one tapped, until Hide. */
  const showOnMap = (id: string) => {
    if (!conversation) return;
    shapeOverlay.show({ conversation, name: peerName, focus: id });
    router.navigate('/');
  };
  const direct = segment === 'direct' && peer !== null;
  return (
    <>
      {direct ? <BackToPeople nav={nav} radio={radio} /> : null}
      <ThreadList
        {...{ thread, shown, markedId }}
        onRetry={sending.retry}
        onShowShape={showOnMap}
      />
      <View style={styles.footer}>
        {direct ? <DirectAttach nav={nav} radio={radio} peerName={peerName} /> : null}
        <ChatFooterSend
          sending={sending}
          placeholder={composerPlaceholder(
            segment,
            radio && peer !== null ? nameOf(radio, peer) : null,
          )}
          disabled={!radio}
          direct={conversation !== null && directPeer(conversation) !== undefined}
        />
      </View>
    </>
  );
}

/** Back to the Direct list from a person's thread. */
function BackToPeople({ nav, radio }: { nav: Navigation; radio: ChatRadio | null }) {
  const styles = useChatStyles();
  const { peer } = nav;
  return (
    <View style={styles.header}>
      <Button
        variant="ghost"
        icon={ChevronLeft}
        label={joinMeta(['Back to people', radio && peer !== null ? nameOf(radio, peer) : null])}
        onPress={() => {
          nav.setPeer(null);
          nav.setAttaching(false);
          nav.setFocus(undefined);
        }}
      />
    </View>
  );
}

/** Share on map in a person's thread: opens the composer that drops or draws a shape. */
function DirectAttach({
  nav,
  radio,
  peerName,
}: {
  nav: Navigation;
  radio: ChatRadio | null;
  peerName: string;
}) {
  const { peer, attaching, setAttaching } = nav;
  /** Opens the composer that drops or draws a shape for this conversation. */
  const compose = (kind: SharedShapeKind, here = false) => {
    if (peer === null) return;
    setAttaching(false);
    router.push({
      pathname: '/share-shape',
      params: { peer: String(peer), kind: String(kind), ...(here ? { here: '1' } : {}) },
    });
  };
  return (
    <AttachMenu
      peerName={peerName}
      attaching={attaching}
      onToggle={() => setAttaching((open) => !open)}
      disabled={!radio}
      compose={compose}
    />
  );
}
