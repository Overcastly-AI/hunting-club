import { SharedShapeKind } from '@huntclub/mesh';
import {
  LocateFixed,
  MapPin,
  MapPinned,
  MessagesSquare,
  Pentagon,
  Spline,
} from 'lucide-react-native';
import type { RefObject } from 'react';
import { FlatList, View } from 'react-native';

import { Alert, Button, Empty } from '../ui';
import { useChatStyles } from './chatStyles';
import { MessageBubble, ShapeBubble } from './components';
import { Composer, QuickReplies } from './Composer';
import { SystemCard } from './SystemCard';
import type { ChatItem, TrackedItem } from './model';
import { shapeCopy } from './shapes';
import { scrollToMessage, type useChatSend } from './useChatThread';

/** A scroll to a message not laid out yet tries again after this. */
const MARK_RETRY_MS = 100;

/** The conversation's messages, newest at the bottom; the one opened at marked for a moment. */
export function ThreadList({
  thread,
  shown,
  markedId,
  onRetry,
  onShowShape,
}: {
  thread: RefObject<FlatList<ChatItem> | null>;
  shown: readonly ChatItem[];
  markedId: string | undefined;
  onRetry: (item: TrackedItem) => void;
  onShowShape: (id: string) => void;
}) {
  const styles = useChatStyles();
  return (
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
            Texts, check-ins and shared harvests show up here. They travel over the radio, no cell
            service needed.
          </Empty>
        </View>
      }
      renderItem={({ item }) => (
        <ThreadItem item={item} marked={item.id === markedId} {...{ onRetry, onShowShape }} />
      )}
    />
  );
}

/** One message in the thread: text, a shared shape, or a system card (a check-in, a harvest). */
function ThreadItem({
  item,
  marked,
  onRetry,
  onShowShape,
}: {
  item: ChatItem;
  marked: boolean;
  onRetry: (item: TrackedItem) => void;
  onShowShape: (id: string) => void;
}) {
  const styles = useChatStyles();
  return (
    <View testID={marked ? 'chat-marked' : undefined} style={marked ? styles.marked : undefined}>
      {item.kind === 'text' ? (
        <MessageBubble item={item} onRetry={() => onRetry(item)} />
      ) : item.kind === 'shape' ? (
        <ShapeBubble
          item={item}
          onShow={() => onShowShape(item.id)}
          onRetry={() => onRetry(item)}
        />
      ) : (
        <SystemCard item={item} />
      )}
    </View>
  );
}

/**
 * Share on map, in a direct thread: drop a pin here or on the map, or draw a line or an area
 * (the composer opens on `compose`).
 */
export function AttachMenu({
  peerName,
  attaching,
  onToggle,
  disabled,
  compose,
}: {
  peerName: string;
  attaching: boolean;
  onToggle: () => void;
  disabled: boolean;
  compose: (kind: SharedShapeKind, here?: boolean) => void;
}) {
  const styles = useChatStyles();
  return (
    <View style={styles.attach}>
      <Button
        variant="outline"
        icon={MapPinned}
        label={shapeCopy.attach}
        spoken={shapeCopy.attachSpoken(peerName)}
        onPress={onToggle}
        disabled={disabled}
        expanded={attaching}
      />
      {attaching ? <AttachChoices peerName={peerName} compose={compose} /> : null}
    </View>
  );
}

/** The Share on map menu: Pin here, Pin on map, Line, Area. */
function AttachChoices({
  peerName,
  compose,
}: {
  peerName: string;
  compose: (kind: SharedShapeKind, here?: boolean) => void;
}) {
  const styles = useChatStyles();
  return (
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
  );
}

/** Quick replies, the composer, and what went wrong sending. */
export function ChatFooterSend({
  sending: { draft, setDraft, problem, send },
  placeholder,
  disabled,
  direct,
}: {
  sending: ReturnType<typeof useChatSend>;
  placeholder: string;
  disabled: boolean;
  direct: boolean;
}) {
  return (
    <>
      <QuickReplies onSend={send} disabled={disabled} />
      <Composer
        placeholder={placeholder}
        value={draft}
        onChange={setDraft}
        onSend={() => send(draft)}
        disabled={disabled}
        direct={direct}
      />
      {problem ? (
        <Alert variant="warning" live>
          {problem}
        </Alert>
      ) : null}
    </>
  );
}
