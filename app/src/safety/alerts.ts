import { HOUR_MS } from '@huntclub/core';
import type { LatLon } from '@huntclub/mesh';

import type { HunterPlace } from '../map/types';

/** Someone else asked for a hand, or someone is overdue. Never styled or worded like an emergency call. */
export type IncomingAlert = {
  kind: 'help' | 'overdue';
  /** One alert per request: "help:<node>:<message id>" or "overdue:<node>:<check-in id>". */
  key: string;
  node: number;
  /** An Ask for a Hand's message id (with `node`, which request to answer). */
  requestId?: number;
  name: string;
  /** When we heard it (ms). */
  heardAt: number;
  pin?: LatLon;
  place?: HunterPlace;
  note?: string;
  /**
   * The full-screen alert was answered or put away. An Ask for a Hand stays open (its pin, and
   * the answer the hunter can change) until the asker ends it or the hunter closes it.
   */
  seen: boolean;
};

/**
 * How long an overdue pin stays on the map after it was heard. An Ask for a Hand stays while it is
 * open (docs/SPEC.md gives it no end; the radio's HelpInbox keeps it until the asker ends it or the
 * hunter closes it, and connectSafetyAlerts takes it off then).
 */
export const ALERT_PIN_TTL_MS = HOUR_MS;

const expired = (alert: IncomingAlert, now: number) =>
  alert.kind !== 'help' && now - alert.heardAt >= ALERT_PIN_TTL_MS;

export type AlertStore = {
  getSnapshot: () => readonly IncomingAlert[];
  subscribe: (listener: () => void) => () => void;
  /**
   * Adds an alert; a repeat of the same key keeps its `seen` state (or takes `seen: true`) and
   * updates the rest.
   */
  add: (alert: Omit<IncomingAlert, 'seen'> & { seen?: boolean }) => void;
  markSeen: (key: string) => void;
  /** Takes alerts off (an Ask for a Hand ended or closed). */
  retain: (keep: (alert: IncomingAlert) => boolean) => void;
  /** Drops overdue alerts older than the pin lifetime (an Ask for a Hand goes when it ends). */
  expire: (now: number) => void;
};

export function createAlertStore(): AlertStore {
  let alerts: readonly IncomingAlert[] = [];
  const listeners = new Set<() => void>();
  const set = (next: readonly IncomingAlert[]) => {
    alerts = next;
    listeners.forEach((l) => l());
  };
  return {
    getSnapshot: () => alerts,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    add(alert) {
      const existing = alerts.find((a) => a.key === alert.key);
      const next = { ...alert, seen: !!(alert.seen || existing?.seen) };
      set(existing ? alerts.map((a) => (a.key === alert.key ? next : a)) : [...alerts, next]);
    },
    retain(keep) {
      const kept = alerts.filter(keep);
      if (kept.length !== alerts.length) set(kept);
    },
    markSeen(key) {
      set(alerts.map((a) => (a.key === key ? { ...a, seen: true } : a)));
    },
    expire(now) {
      const kept = alerts.filter((a) => !expired(a, now));
      if (kept.length !== alerts.length) set(kept);
    },
  };
}

/** The alert to show full screen: the oldest one not yet answered. */
export function nextUnseen(alerts: readonly IncomingAlert[]): IncomingAlert | undefined {
  return alerts.find((a) => !a.seen);
}
