import type { SelfPromptEvent } from '@huntclub/core';

import type { SafetyRadio } from '../safety/SafetyRadio';

/**
 * A safety radio for one screen's test: our own "Still out?" prompt already up (or none), and an
 * Ask for a Hand that has not been sent. `help.ask` is a mock so tests can see a send.
 */
export function safetyRadio(selfPrompt: SelfPromptEvent | null = null): SafetyRadio {
  return {
    audience: 'party',
    client: { nodes: new Map() },
    help: { current: null, on: () => () => undefined, ask: jest.fn(), cancel: jest.fn() },
    overdue: { selfPrompt, on: () => () => undefined },
  } as unknown as SafetyRadio;
}
