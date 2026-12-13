import {
  readSignal,
  type MeshSignal,
  type SignalInput,
  type TracerouteResult,
} from '@huntclub/mesh';
import { SECOND_MS, describeFreshness } from '@huntclub/shared';
import {
  RadioTower,
  Signal,
  SignalHigh,
  SignalLow,
  SignalMedium,
  SignalZero,
} from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { joinMeta } from '@huntclub/design';
import { makeUiStyles, uiText, useUiTheme } from '../../theme';
import { Alert, Button, ListRow, Sheet } from '../../ui';
import { ControlIcon } from '../../ui/icon';
import { radioCopy } from '../copy';
import { meshSignalWords, signalBars, tracerouteWords } from '../meshSignal';
import { useOptionalRadio, type RadioContextValue } from '../RadioProvider';

const copy = radioCopy.meshSignal;

const BAR_ICONS = [SignalZero, SignalLow, SignalMedium, SignalHigh] as const;

/**
 * Bars for a person's signal, like a phone's: 3 Strong, 2 OK, 1 Weak, none when not heard
 * lately. Decoration only: its row always says the level in words. Never coloured by level, so
 * a weak link reads as a reading, not an alarm.
 */
export function SignalIcon({ signal }: { signal: MeshSignal }) {
  const ui = useUiTheme();
  const bars = signalBars(signal);
  // Heard, but no SNR yet: the plain icon, no bar count to claim.
  const icon = signal.kind === 'heard' && signal.level === null ? Signal : BAR_ICONS[bars];
  return (
    <View style={useStyles().icon} testID={`signal-bars-${bars}`}>
      <ControlIcon
        icon={icon}
        size={ui.control.icon}
        color={ui.colors[bars ? 'foreground' : 'muted-foreground']}
      />
    </View>
  );
}

/**
 * A person's signal as the linked radio hears it now (its node DB), re-read on each `now` tick.
 * `heardAt` (ms, phone clock), when the caller keeps its own record of when the person was last
 * heard (the party does), stands in for the radio's last-heard time, which runs on the radio's
 * clock. `node` undefined (a member whose radio we don't know) or no radio link: never heard.
 */
export function usePersonSignal(
  node: number | undefined,
  now: number,
  heardAt?: number,
): { signal: MeshSignal; input: SignalInput | undefined } {
  const radio = useOptionalRadio();
  const record = node === undefined ? undefined : radio?.signalOf(node);
  const input =
    heardAt === undefined ? record : { ...record, lastHeard: Math.floor(heardAt / SECOND_MS) };
  return { signal: readSignal(input, now), input };
}

type SheetProps = {
  /** The person's radio (node number). */
  node: number;
  name: string;
  /** As usePersonSignal's. */
  heardAt?: number;
  now: number;
  visible: boolean;
  onClose: () => void;
};

/**
 * Signal to one person: the reading in words with its bars, an honest note on what it measures
 * (a relayed packet's signal is the nearest relay's), and Check signal, a stock traceroute that
 * measures every hop there and back. Works over the radio alone: no internet, no account.
 */
export function PersonSignalSheet({ node, name, heardAt, now, visible, onClose }: SheetProps) {
  const styles = useStyles();
  const radio = useOptionalRadio();
  const { signal, input } = usePersonSignal(node, now, heardAt);
  const words = meshSignalWords(signal);
  const { checking, result, check } = useSignalCheck(radio, node);
  const heard =
    signal.kind === 'heard' && input?.lastHeard
      ? describeFreshness(input.lastHeard * SECOND_MS, now)
      : null;
  const note = signalNote(signal, name);

  return (
    <Sheet visible={visible} title={copy.sheet.title(name)} onClose={onClose}>
      <ListRow
        divided={false}
        leading={<SignalIcon signal={signal} />}
        title={words.short}
        {...(heard ? { detail: copy.heardAgo(heard.spoken) } : {})}
        accessibilityLabel={joinMeta([words.spoken, heard ? copy.heardAgo(heard.spoken) : null])}
      />
      {note ? <Text style={styles.body}>{note}</Text> : null}
      {result ? (
        <Alert
          variant={result.status === 'answered' ? 'info' : 'default'}
          title={copy.sheet.result}
          live
        >
          {tracerouteWords(result, name)}
        </Alert>
      ) : null}
      <Button
        variant="outline"
        icon={RadioTower}
        label={checking ? copy.sheet.checking : copy.sheet.check}
        loading={checking}
        disabled={checking || !radio}
        accessibilityHint={copy.sheet.checkHint}
        onPress={() => void check()}
      />
      <Text style={styles.body}>{copy.sheet.checkHint}</Text>
      <Button variant="ghost" label={copy.sheet.done} onPress={onClose} />
    </Sheet>
  );
}

/**
 * Check signal: a stock traceroute to `node` (RadioController.checkSignal), its result kept once
 * it answers while the sheet is still open.
 */
function useSignalCheck(radio: RadioContextValue | null, node: number) {
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<TracerouteResult | null>(null);
  const live = useRef(true);
  useEffect(
    () => () => {
      live.current = false;
    },
    [],
  );

  const check = async () => {
    if (!radio) return;
    setChecking(true);
    setResult(null);
    const r = await radio.checkSignal(node);
    if (!live.current) return;
    setChecking(false);
    setResult(r);
  };
  return { checking, result, check };
}

/** What a heard reading measures: a relayed packet's is the nearest relay's signal. */
function signalNote(signal: MeshSignal, name: string): string | null {
  return signal.kind !== 'heard'
    ? null
    : signal.route.kind === 'relayed'
      ? copy.sheet.relayNote(name)
      : signal.route.kind === 'direct'
        ? copy.sheet.directNote
        : null;
}

const useStyles = makeUiStyles((ui) => ({
  body: { ...uiText('body'), color: ui.colors['muted-foreground'] },
  // As wide as a row's 32 px avatar, so icons and avatars line up down a list.
  icon: { width: ui.control.avatar, alignItems: 'center', justifyContent: 'center' },
}));
