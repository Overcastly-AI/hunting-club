import { FREE_PARTY_MAX_MEMBERS, type PartyMemberView, type PartyService } from '@huntclub/core';
import { joinMeta } from '@huntclub/design';
import { describeBattery, type MeshSignal } from '@huntclub/mesh';
import { describeFreshness, initialsFor } from '@huntclub/shared';
import { LogOut, Users } from 'lucide-react-native';
import { useContext, useState, type ReactNode } from 'react';
import { Text, View } from 'react-native';

import { QrCode } from '../components/QrCode';
import { SlideToConfirm } from '../components/SlideToConfirm';
import { useNow } from '../hooks/useNow';
import { batteryText } from '../radio/battery';
import { radioCopy } from '../radio/copy';
import { useHelpState } from '../safety/hooks';
import { HELP_ENDED_LEFT_PARTY } from '../safety/wording';
import { meshSignalWords } from '../radio/meshSignal';
import { PersonSignalSheet, SignalIcon, usePersonSignal } from '../radio/ui/PersonSignal';
import { makeUiStyles, uiText } from '../theme';
import { Alert, Avatar, Button, ListGroup, ListGroupBody, ListRow, Sheet } from '../ui';
import { partyCopy } from './copy';
import { PartyRadioContext } from './PartyRadio';
import { RemoveMember } from './RemoveMember';
import { usePartyView } from './usePartyView';
import { useStartParty } from './useStartParty';

/** Points across; big enough to scan from arm's length. */
export const PARTY_QR_SIZE = 240;

const copy = partyCopy.section;

/**
 * Club tab: your party, any time after onboarding. With no party, Start a party; in one, who is
 * in it (name, when their radio was last heard, its battery), the Party QR code while there is
 * room (max 3 hunters, PartyService), and Leave party behind a slide. All on the radio: no
 * internet and no account. The QR link holds the channel key: never log it.
 */
export function PartySection() {
  const service = useContext(PartyRadioContext);
  const party = usePartyView(service);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const setError = (text: string | null) => setMessage(text ? { text, ok: false } : null);
  const { starting, start } = useStartParty(service, setError);

  /** Leaves on the radio (it moves to a private channel of its own); says how it went. */
  const leave = async (): Promise<boolean> => {
    if (!service) return false;
    setMessage(null);
    try {
      await service.leave();
      setMessage({ text: service.leavePending ? copy.leftRadioLater : copy.left, ok: true });
      return true;
    } catch {
      setError(copy.leaveFailed);
      return false;
    }
  };

  // Our Ask for a Hand ended when we left a party (by Leave party or Leave and join): said here,
  // calmly, until we ask again.
  const helpEnded = useHelpState()?.endedBy === 'leftParty';
  const feedback = partyFeedback(message, helpEnded);

  if (!service || !party) {
    return (
      <NoParty
        feedback={feedback}
        hasRadio={!!service}
        starting={starting}
        onStart={() => void start()}
      />
    );
  }

  return (
    <>
      <ListGroup title={copy.title}>
        {feedback ? <ListGroupBody>{feedback}</ListGroupBody> : null}
        <PartyMembers service={service} />
      </ListGroup>
      <PartyQr service={service} />
      <LeaveParty onLeave={leave} />
    </>
  );
}

/**
 * What the party section says above it: how the last start or leave went, and that our Ask for a
 * Hand ended when we left a party.
 */
function partyFeedback(message: { text: string; ok: boolean } | null, helpEnded: boolean) {
  return message || helpEnded ? (
    <>
      {message ? (
        <Alert variant={message.ok ? 'success' : 'warning'} live>
          {message.text}
        </Alert>
      ) : null}
      {helpEnded ? (
        <Alert variant="info" live>
          {HELP_ENDED_LEFT_PARTY}
        </Alert>
      ) : null}
    </>
  ) : null;
}

/** No party yet: Start a party (it needs a radio). */
function NoParty({
  feedback,
  hasRadio,
  starting,
  onStart,
}: {
  feedback: ReactNode;
  hasRadio: boolean;
  starting: boolean;
  onStart: () => void;
}) {
  const styles = useStyles();
  return (
    <ListGroup title={copy.title}>
      <ListGroupBody>
        {feedback}
        <Text style={styles.body}>{hasRadio ? copy.empty : copy.needsRadio}</Text>
        <Button
          variant="default"
          icon={Users}
          label={starting ? partyCopy.step.starting : partyCopy.step.start}
          loading={starting}
          disabled={!hasRadio}
          onPress={onStart}
        />
      </ListGroupBody>
    </ListGroup>
  );
}

/** The other hunters in the party: a row each, refreshed as their radios are heard. */
function PartyMembers({ service }: { service: PartyService }) {
  const styles = useStyles();
  // The service updates members in place as radios are heard: read them fresh on each tick.
  const now = useNow();
  const members = service.current?.members ?? [];
  if (members.length === 0) {
    return (
      <ListGroupBody>
        <Text style={styles.body}>{copy.waiting}</Text>
      </ListGroupBody>
    );
  }
  return (
    <>
      {members.map((member) => (
        <MemberRow key={member.node} service={service} member={member} now={now} />
      ))}
    </>
  );
}

/**
 * Words for a member's row: when their radio was last heard and how well (or how long it has
 * been quiet, by the radio's own record), then its battery.
 */
export function memberDetail(member: PartyMemberView, now: number, signal: MeshSignal): string {
  const heard = copy.heard(describeFreshness(member.lastHeard, now).spoken);
  const words = meshSignalWords(signal).short;
  return joinMeta([
    ...(signal.kind === 'heard' ? [heard, words] : signal.kind === 'quiet' ? [words] : [heard]),
    batteryText(describeBattery(member.batteryLevel, member.batteryAt, now)),
  ]);
}

/**
 * A member's row: a tap opens how well your radio hears theirs, with Check signal. A member whose
 * radio has gone quiet can be removed from the party under it.
 */
function MemberRow({
  service,
  member,
  now,
}: {
  service: PartyService;
  member: PartyMemberView;
  now: number;
}) {
  const [signalOpen, setSignalOpen] = useState(false);
  const { signal } = usePersonSignal(member.node, now, member.lastHeard);
  const name = member.name ?? copy.unnamed;
  const detail = memberDetail(member, now, signal);
  return (
    <>
      <ListRow
        leading={<Avatar initials={initialsFor(name)} accessibilityLabel={name} />}
        title={name}
        detail={detail}
        trailing={<SignalIcon signal={signal} />}
        chevron
        accessibilityLabel={`${name}. ${detail}`}
        accessibilityHint={radioCopy.meshSignal.rowHint}
        onPress={() => setSignalOpen(true)}
      />
      {member.isCurrent ? null : <RemoveMember service={service} node={member.node} name={name} />}
      {signalOpen ? (
        <PersonSignalSheet
          node={member.node}
          name={name}
          heardAt={member.lastHeard}
          now={now}
          visible
          onClose={() => setSignalOpen(false)}
        />
      ) : null}
    </>
  );
}

/** The Party QR code friends scan to join; once the party is full, a note in its place. */
function PartyQr({ service }: { service: PartyService }) {
  const styles = useStyles();
  const qr = partyCopy.qr;
  const link = service.qrLink();
  return (
    <ListGroup title={qr.title}>
      <ListGroupBody>
        {link ? (
          <>
            <Text style={styles.body}>{qr.body}</Text>
            <View style={styles.code}>
              <QrCode value={link} size={PARTY_QR_SIZE} accessibilityLabel={qr.imageLabel} />
            </View>
            <Text style={styles.body}>{qr.keepPrivate}</Text>
          </>
        ) : (
          <Alert variant="info">{qr.full(FREE_PARTY_MAX_MEMBERS)}</Alert>
        )}
      </ListGroupBody>
    </ListGroup>
  );
}

/** Leave party, confirmed with a slide so a pocket tap can't drop you from the party. */
function LeaveParty({ onLeave }: { onLeave: () => Promise<boolean> }) {
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const confirm = async () => {
    setLeaving(true);
    const left = await onLeave();
    setLeaving(false);
    if (!left) setOpen(false); // the reason shows on the Party group
  };

  return (
    <>
      <ListGroup>
        <ListGroupBody>
          <Button
            variant="outline"
            icon={LogOut}
            label={copy.leave}
            onPress={() => setOpen(true)}
          />
        </ListGroupBody>
      </ListGroup>
      <Sheet visible={open} title={copy.leaveTitle} onClose={() => setOpen(false)}>
        <Text style={styles.body}>{copy.leaveBody}</Text>
        <SlideToConfirm
          label={copy.slideToLeave}
          disabled={leaving}
          onConfirm={() => void confirm()}
        />
      </Sheet>
    </>
  );
}

const useStyles = makeUiStyles((ui) => ({
  body: { ...uiText('body'), color: ui.colors['muted-foreground'] },
  // The code keeps its own white quiet zone; the rounded frame only sets it off the group.
  code: { alignSelf: 'center', borderRadius: ui.radius.md, overflow: 'hidden' },
}));
