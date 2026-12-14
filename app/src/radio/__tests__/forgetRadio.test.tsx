/**
 * Forgetting the radio while checked in (docs/SPEC.md: location is shared only while checked in).
 * A forgotten radio keeps its settings, so a linked one has position sharing taken off every
 * channel first; one out of reach is forgotten only once the hunter says so, after being told to
 * check out first. The app's whole radio stack over a simulated mesh (radioPhones).
 */
import { HUNT_POSITION_PRECISION, CheckInMode } from '@huntclub/mesh';
import { MemorySafetyStore } from '@huntclub/core';
import { T0, precisions } from '@huntclub/core/testing';
import { FakeAir } from '@huntclub/mesh/testing';
import { act } from '@testing-library/react-native';

import { PERMISSION_BUTTONS } from '../../permissions/askPermission';
import { answerAlerts } from '../../test-utils/alerts';
import { RADIO_A } from '../../test-utils/radioFixtures';
import { PIN, phone, wait, type RadioPhone } from '../../test-utils/radioPhones';
import { radioCopy } from '../copy';
import { forgetRadio } from '../forgetRadio';

beforeEach(() => jest.useFakeTimers({ now: T0 }));
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

const NO_SHARING = Array<number>(8).fill(0);
const words = radioCopy.repair.stillSharing;

/** Our phone, its radio linked, checked in on the move (or not). */
async function out({ checkedIn = true, safetyStore = new MemorySafetyStore() } = {}) {
  const me = await phone(new FakeAir(), RADIO_A, 1, { safetyStore });
  await wait(1_000);
  if (checkedIn) {
    await act(async () => {
      me.contexts.checkIn!.checkIns.checkIn({ mode: CheckInMode.Moving, pin: PIN });
    });
    await wait(2_000);
    expect(precisions(me.radio)).toContain(HUNT_POSITION_PRECISION);
  }
  return me;
}

async function forget(me: RadioPhone) {
  let forgotten: boolean | undefined;
  await act(async () => {
    const done = me.contexts.radio!.forget().then((result) => (forgotten = result));
    await jest.advanceTimersByTimeAsync(5_000);
    await done;
  });
  return forgotten;
}

it('a linked radio stops sharing on every channel before it is forgotten, with no warning', async () => {
  const me = await out();
  const alerts = answerAlerts(words.forget);
  await expect(forget(me)).resolves.toBe(true);
  expect(precisions(me.radio)).toEqual(NO_SHARING);
  expect(alerts).not.toHaveBeenCalled();
  expect(me.store.value).toBeNull();
  expect(me.contexts.radio!.pairedRadio).toBeNull();
  await me.view.unmount();
});

it('out of reach while checked in: warns to check out first; Not now keeps the radio', async () => {
  const me = await out();
  await act(async () => me.radio.dropLink());
  await wait(1_000);
  const alerts = answerAlerts(PERMISSION_BUTTONS.notNow);

  await expect(forget(me)).resolves.toBe(false);
  expect(alerts.mock.calls.map((c) => [c[0], c[1]])).toEqual([[words.title, words.body]]);
  expect(me.store.value).not.toBeNull();
  expect(me.contexts.radio!.pairedRadio).not.toBeNull();
  await me.view.unmount();
});

it('out of reach while checked in: Forget anyway forgets it', async () => {
  const me = await out();
  await act(async () => me.radio.dropLink());
  await wait(1_000);
  answerAlerts(words.forget);

  await expect(forget(me)).resolves.toBe(true);
  expect(me.store.value).toBeNull();
  await me.view.unmount();
});

it('out of reach and checked out: nothing to warn about', async () => {
  const me = await out({ checkedIn: false });
  await act(async () => me.radio.dropLink());
  await wait(1_000);
  const alerts = answerAlerts(words.forget);

  await expect(forget(me)).resolves.toBe(true);
  expect(alerts).not.toHaveBeenCalled();
  expect(me.store.value).toBeNull();
  await me.view.unmount();
});

it('no radio link at all (Bluetooth not allowed): the check-in kept on the phone still warns', async () => {
  const safetyStore = new MemorySafetyStore();
  const me = await out({ safetyStore });
  await me.view.unmount();
  const controller = { forget: jest.fn(async () => undefined) };
  const alerts = answerAlerts(PERMISSION_BUTTONS.notNow);

  await expect(forgetRadio({ controller, services: null, safetyStore })).resolves.toBe(false);
  expect(alerts).toHaveBeenCalledTimes(1);
  expect(controller.forget).not.toHaveBeenCalled();
  // Nothing kept on the phone (never checked in here): forgotten at once.
  const fresh = new MemorySafetyStore();
  await expect(forgetRadio({ controller, services: null, safetyStore: fresh })).resolves.toBe(true);
  expect(controller.forget).toHaveBeenCalledTimes(1);
  expect(alerts).toHaveBeenCalledTimes(1);
});

it('says it in plain words, never naming channels or precision', () => {
  expect(words.body).toBe('Check out first, or this radio keeps sharing where it is.');
  expect(Object.values(words).join(' ')).not.toMatch(/channel|precision|key/i);
});
