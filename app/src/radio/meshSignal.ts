import { joinMeta } from '@huntclub/design';
import {
  bleSignalLevel,
  routeSignal,
  type MeshSignal,
  type SignalLevel,
  type SignalRoute,
  type TracerouteResult,
} from '@huntclub/mesh';
import { SECOND_MS, formatDuration, pluralize, type Wording } from '@huntclub/shared';

import { radioCopy } from './copy';

const copy = radioCopy.meshSignal;

const levelWord = (level: SignalLevel) => copy.level[level];

/** A signal level said in full: "Strong signal", "OK signal", "Weak signal". */
export const signalLevelLabel = (level: SignalLevel) => copy.spoken.level(levelWord(level));

/** How well the phone hears a radio in the pairing scan list, from its Bluetooth RSSI (dBm). */
export const scanSignalLabel = (rssi: number) => signalLevelLabel(bleSignalLevel(rssi));

/**
 * A person's signal in words, short for a row ("Strong, direct", "Via 2 relays, nearest OK",
 * "Not heard for 12 min") and spoken for screen readers. A relayed reading always says the
 * signal is the nearest relay's.
 */
export function meshSignalWords(signal: MeshSignal): Wording {
  if (signal.kind === 'never') return { short: copy.notHeardYet, spoken: copy.notHeardYet };
  if (signal.kind === 'quiet') {
    const span = formatDuration(signal.ageMs);
    return { short: copy.notHeardFor(span.short), spoken: copy.notHeardFor(span.spoken) };
  }
  return heardWords(signal.level, signal.route);
}

function heardWords(level: SignalLevel | null, route: SignalRoute): Wording {
  const said = level ? levelWord(level) : null;
  if (route.kind === 'direct') {
    return said
      ? { short: `${said}, ${copy.direct}`, spoken: copy.spoken.direct(said) }
      : { short: copy.spoken.directOnly, spoken: copy.spoken.directOnly };
  }
  if (route.kind === 'relayed') {
    const relays = pluralize(route.relays, 'relay');
    const via = copy.relays(relays);
    return said
      ? {
          short: `${via}, ${copy.nearest(said)}`,
          spoken: copy.spoken.relayed(relays, said),
        }
      : { short: via, spoken: copy.spoken.relayedOnly(relays) };
  }
  return said
    ? { short: said, spoken: copy.spoken.level(said) }
    : { short: copy.heard, spoken: copy.heard };
}

/** Which bars the signal icon shows: 3 Strong, 2 OK, 1 Weak, 0 not heard lately. */
export function signalBars(signal: MeshSignal): 0 | 1 | 2 | 3 {
  if (signal.kind !== 'heard') return 0;
  return signal.level === 'strong' ? 3 : signal.level === 'ok' ? 2 : 1;
}

/** What a Check signal found, in a sentence (the sheet's result line). */
export function tracerouteWords(result: TracerouteResult, name: string): string {
  const sheet = copy.sheet;
  switch (result.status) {
    case 'answered': {
      const path = routeSignal(result.report);
      const route =
        path.relays === 0
          ? copy.direct
          : copy.relays(pluralize(path.relays, 'relay')).toLowerCase();
      const level = path.level ? sheet.path(levelWord(path.level)) : sheet.pathUnknown;
      return joinMeta([level, route]);
    }
    case 'tooSoon':
      // Whole seconds, rounded up: never "check again in 0 seconds".
      return sheet.tooSoon(
        formatDuration(Math.ceil(result.retryInMs / SECOND_MS) * SECOND_MS).spoken,
      );
    case 'noAnswer':
      return sheet.noAnswer(name);
    case 'notSent':
      return sheet.notSent;
  }
}
