import { joinMeta, UI_BORDER_WIDTH } from '@huntclub/design';
import { router } from 'expo-router';
import { useContext, useEffect, useMemo, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Text, View } from 'react-native';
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
import { Composer, MessageBubble, QuickReplies, ShapeBubble, SystemCard } from './components';
import { shapeOverlay } from './shapeOverlay';
import { shapeCopy } from './shapes';
import {
  SEGMENT_LABELS,
  chatSegments,
  conversationItems,
  directConversation,
  directPeer,
  directPeers,
  groupConversation,
  type ChatSegment,
  type ConversationKey,
  type TrackedItem,
} from './model';
import { Alert, Button, Empty, Tabs, TabsList, TabsTrigger } from '../ui';

/** The composer's placeholder: who the message goes to. */
export function composerPlaceholder(segment: ChatSegment, peerName: string | null): string {
  if (segment === 'club') return 'Message the club';
  if (segment === 'party') return 'Message your party';
  return peerName ? `Message ${peerName}` : 'Message';
}

/**
 * Where the Chat tab opens: a direct thread, and whether its Share on map menu is open (the
 * dev-only screenshot mode), or a group conversation (a tapped notification).
 */
export type ChatOpening = { peer: number; attaching: boolean } | { group: 'club' | 'party' };

/** The opening for a conversation (a tapped notification's link). */
export function openingFor(conversation: ConversationKey): ChatOpening {
  const peer = directPeer(conversation);
  return peer === undefined
    ? { group: conversation === 'group:club' ? 'club' : 'party' }
    : { peer, attaching: false };
}

const openingPeer = (opening: ChatOpening) => ('peer' in opening ? opening.peer : null);
const openingAttaching = (opening: ChatOpening) => 'attaching' in opening && opening.attaching;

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
  /** The segment an opening shows: a group this phone has, or Direct. */
  const segmentOf = (o: ChatOpening): ChatSegment =>
    'group' in o ? (segments.includes(o.group) ? o.group : segments[0]!) : 'direct';
  const [chosen, setSegment] = useState<ChatSegment>(opening ? segmentOf(opening) : segments[0]!);
  // A segment that went away (the club's party ended) falls back to the first one.
  const segment = segments.includes(chosen) ? chosen : segments[0]!;
  const [peer, setPeer] = useState<number | null>(opening ? openingPeer(opening) : null);
  const [attaching, setAttaching] = useState(opening ? openingAttaching(opening) : false);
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
    }
  }

  const conversation: ConversationKey | null =
    segment === 'direct'
      ? peer === null
        ? null
        : directConversation(peer)
      : groupConversation(segment);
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

  const peerName = peer === null ? '' : radio ? nameOf(radio, peer) : `!${peer.toString(16)}`;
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

  const people = radio
    ? [
        ...new Set([
          ...directPeers(items).map((p) => p.node),
          ...[...radio.client.nodes.keys()].filter((n) => n !== radio.client.myNodeNum),
        ]),
      ]
    : directPeers(items).map((p) => p.node);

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
          <Tabs
            value={segment}
            onValueChange={(s) => {
              setSegment(s);
              setPeer(null);
            }}
          >
            <TabsList style={styles.stretch}>
              {segments.map((s) => (
                <TabsTrigger key={s} value={s} label={SEGMENT_LABELS[s]} />
              ))}
            </TabsList>
          </Tabs>
          {!radio ? <NeedsRadio reason={radioCopy.needsRadio.chat} /> : null}
        </View>
        <MapStrip height={sizes.chatMapStrip} onPress={() => router.navigate('/')} />

        {segment === 'direct' && peer === null ? (
          <FlatList
            contentContainerStyle={styles.list}
            data={people}
            keyExtractor={(n) => String(n)}
            ListEmptyComponent={
              <Empty icon={Users} title="Nobody to message yet">
                People appear once your radio hears them.
              </Empty>
            }
            renderItem={({ item: node }) => (
              <Button
                variant="outline"
                icon={UserRound}
                label={radio ? nameOf(radio, node) : `!${node.toString(16)}`}
                onPress={() => setPeer(node)}
              />
            )}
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
                  }}
                />
              </View>
            ) : null}
            <FlatList
              inverted
              style={styles.flex}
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
              renderItem={({ item }) =>
                item.kind === 'text' ? (
                  <MessageBubble item={item} onRetry={() => retry(item)} />
                ) : item.kind === 'shape' ? (
                  <ShapeBubble
                    item={item}
                    onShow={() => showOnMap(item.id)}
                    onRetry={() => retry(item)}
                  />
                ) : (
                  <SystemCard item={item} />
                )
              }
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
  list: { padding: spacing.sm + spacing.xs, gap: spacing.sm, flexGrow: 1 },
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
