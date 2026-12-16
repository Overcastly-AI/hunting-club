import type { HeardHelp, HelpState, SelfPromptEvent } from '@huntclub/core';
import { useCallback, useContext, useSyncExternalStore } from 'react';

import { alertStore } from './alertStore';
import { SafetyRadioContext, type SafetyRadio } from './SafetyRadio';

/** The safety radio (null until a radio is connected). */
export function useSafetyRadio() {
  return useContext(SafetyRadioContext);
}

type Help = SafetyRadio['help'];
/** `help.current` returns a fresh copy each call; keep the last one so snapshots stay stable. */
const lastHelpState = new WeakMap<Help, HelpState | null>();
const noRadio = () => () => undefined;

/** Our own Ask for a Hand, kept current (null when we haven't asked). */
export function useHelpState(): HelpState | null {
  const radio = useSafetyRadio();
  const subscribe = useCallback(
    (onChange: () => void) =>
      radio
        ? radio.help.on('change', (state) => {
            lastHelpState.set(radio.help, state);
            onChange();
          })
        : noRadio(),
    [radio],
  );
  return useSyncExternalStore(subscribe, () => {
    if (!radio) return null;
    if (!lastHelpState.has(radio.help)) lastHelpState.set(radio.help, radio.help.current);
    return lastHelpState.get(radio.help) ?? null;
  });
}

/**
 * Whether our radio can take a copy now (its client is ready): false with no radio, or while the
 * link is down or being set up. Kept current.
 */
export function useRadioLinked(): boolean {
  const radio = useSafetyRadio();
  const subscribe = useCallback(
    (onChange: () => void) => (radio ? radio.client.on('state', onChange) : noRadio()),
    [radio],
  );
  return useSyncExternalStore(subscribe, () => radio?.client.state === 'ready');
}

type Inbox = SafetyRadio['helpInbox'];
/** `helpInbox.all` returns fresh copies each call; keep the last list so snapshots stay stable. */
const lastHeard = new WeakMap<Inbox, readonly HeardHelp[]>();
const NONE_HEARD: readonly HeardHelp[] = [];

/**
 * Other hunters' Ask for a Hand still open on this phone (seen or not, answered or not, ended by
 * the asker but not yet closed), oldest first, kept current.
 */
export function useHeardHelp(): readonly HeardHelp[] {
  const radio = useSafetyRadio();
  const subscribe = useCallback(
    (onChange: () => void) =>
      radio
        ? radio.helpInbox.on('change', (all) => {
            lastHeard.set(radio.helpInbox, all);
            onChange();
          })
        : noRadio(),
    [radio],
  );
  return useSyncExternalStore(subscribe, () => {
    if (!radio) return NONE_HEARD;
    if (!lastHeard.has(radio.helpInbox)) lastHeard.set(radio.helpInbox, radio.helpInbox.all);
    return lastHeard.get(radio.helpInbox)!;
  });
}

type Overdue = SafetyRadio['overdue'];
/** The prompt as last announced; starts from the one already up (see useSelfPrompt). */
const lastPrompt = new WeakMap<Overdue, SelfPromptEvent | null>();

/**
 * Core's "Still out?" prompt at our deadline; null once answered or cleared. Starts from the prompt
 * already up when the radio's services arrive (brought back after a relaunch or a new radio link).
 */
export function useSelfPrompt(): SelfPromptEvent | null {
  const radio = useSafetyRadio();
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!radio) return noRadio();
      const { overdue } = radio;
      const offs = [
        overdue.on('selfPrompt', (prompt) => {
          lastPrompt.set(overdue, prompt);
          onChange();
        }),
        overdue.on('selfPromptCleared', () => {
          lastPrompt.set(overdue, null);
          onChange();
        }),
      ];
      // Raised between the first read and now: React reads the snapshot again after subscribing.
      if (!lastPrompt.get(overdue) && overdue.selfPrompt)
        lastPrompt.set(overdue, overdue.selfPrompt);
      return () => offs.forEach((off) => off());
    },
    [radio],
  );
  return useSyncExternalStore(subscribe, () => {
    if (!radio) return null;
    if (!lastPrompt.has(radio.overdue)) lastPrompt.set(radio.overdue, radio.overdue.selfPrompt);
    return lastPrompt.get(radio.overdue) ?? null;
  });
}

/** Other hunters' help requests and overdue alerts. */
export function useIncomingAlerts() {
  return useSyncExternalStore(alertStore.subscribe, alertStore.getSnapshot);
}
