import type { SafetySnapshot, SelfPromptEvent } from '@huntclub/core';
import { CheckInMode } from '@huntclub/mesh';

import type { SafetyRadio } from '../safety/SafetyRadio';

/**
 * A safety radio for one screen's test: our own "Still out?" prompt already up (or none), and an
 * Ask for a Hand that has not been sent. `help.ask` is a mock so tests can see a send.
 */
export function safetyRadio(selfPrompt: SelfPromptEvent | null = null): SafetyRadio {
  return {
    audience: 'party',
    client: { nodes: new Map(), state: 'ready', on: () => () => undefined },
    help: { current: null, on: () => () => undefined, ask: jest.fn(), cancel: jest.fn() },
    overdue: { selfPrompt, on: () => () => undefined },
  } as unknown as SafetyRadio;
}

/** A saved safety state with something in every part: checked in, a help ask, overdue, a board. */
export const SAFETY_SNAPSHOT: SafetySnapshot = {
  checkIn: {
    placement: { mode: CheckInMode.Spot, pin: { lat: 46, lon: -94 }, name: 'Oak ridge' },
    messageId: 11,
    checkedInAt: 1,
    modeSince: 1,
    until: 5,
  },
  help: { id: 22, attempts: 3, startedAt: 2 },
  overdue: { alerted: ['7:9'], selfPrompt: { overdueAt: 9, alertAt: 10 } },
  board: {
    group: 'party',
    checkIns: [{ node: 7, mode: CheckInMode.Moving, checkInId: 33, since: 4 }],
  },
};
