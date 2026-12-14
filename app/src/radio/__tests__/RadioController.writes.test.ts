// What RadioController writes for the hunter (the radio's owner, the remembered radio) when the
// write does not go through: nothing is shown as done until it is, and nothing goes unhandled.
import { CORE_CONFIG, helpRetryDelay } from '@huntclub/core';
import type { SettingsResult } from '@huntclub/mesh';
import { FakeRadio } from '@huntclub/mesh/testing';

import { controllerPhone, readyPhone, untilSnapshot } from '../../test-utils/radioController';
import { FOUND_RADIO, RADIO_A, memoryStore } from '../../test-utils/radioFixtures';
import { RadioNotSavedError } from '../radioLink';

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const JAKE = { longName: 'Jake Miller', shortName: 'JM' };
const SAM = { longName: 'Sam Ortiz', shortName: 'SO' };
/** The first retry of a settings write the radio did not take. */
const FIRST_RETRY_MS = helpRetryDelay(1, CORE_CONFIG.sharingRetry);
const NOT_TAKEN: SettingsResult = { written: 2, failed: { status: 'timeout' } };

/** A ready phone whose next owner write fails as `fail` says; later writes reach the radio. */
async function ownerWriteFails(fail: () => Promise<SettingsResult>) {
  const phone = await readyPhone();
  const client = phone.controller.client!;
  const setOwner = jest.spyOn(client, 'setOwner').mockImplementationOnce(fail);
  jest.useFakeTimers({ advanceTimers: true });
  return { ...phone, setOwner };
}

describe('RadioController setOwner when the radio does not take it', () => {
  it.each([
    ['fails a part of the write', () => Promise.resolve(NOT_TAKEN)],
    ['rejects (the link went mid-write)', () => Promise.reject(new Error('link lost'))],
  ])('the write %s: tried again until the radio has it', async (_name, fail) => {
    const { controller, radio, setOwner } = await ownerWriteFails(fail);
    expect(controller.setOwner(JAKE)).toBe(true);
    await jest.advanceTimersByTimeAsync(0);
    expect(setOwner).toHaveBeenCalledTimes(1);

    await jest.advanceTimersByTimeAsync(FIRST_RETRY_MS);
    expect(setOwner).toHaveBeenCalledTimes(2);
    expect(setOwner).toHaveBeenLastCalledWith(JAKE);
    await untilSnapshot(controller, () => radio.user.longName === JAKE.longName);
    expect(controller.getSnapshot().radio).toMatchObject(JAKE);
    await controller.dispose();
  });

  it('a newer name asked for meanwhile is the one retried, never the older', async () => {
    const { controller, radio, setOwner } = await ownerWriteFails(() => Promise.resolve(NOT_TAKEN));
    controller.setOwner(JAKE);
    controller.setOwner(SAM);
    await untilSnapshot(controller, () => radio.user.longName === SAM.longName);
    await jest.advanceTimersByTimeAsync(FIRST_RETRY_MS * 4);
    expect(setOwner.mock.calls).toEqual([[JAKE], [SAM]]);
    await controller.dispose();
  });

  it('the link ends before the retry: nothing more is written', async () => {
    const { controller, setOwner } = await ownerWriteFails(() => Promise.resolve(NOT_TAKEN));
    controller.setOwner(JAKE);
    await jest.advanceTimersByTimeAsync(0);
    await controller.dispose();
    await jest.advanceTimersByTimeAsync(FIRST_RETRY_MS * 4);
    expect(setOwner).toHaveBeenCalledTimes(1);
  });
});

describe('RadioController remembering a radio it paired', () => {
  it('the save fails: pairing fails, the radio is not shown as remembered and the link ends', async () => {
    const store = memoryStore();
    jest.spyOn(store, 'save').mockRejectedValueOnce(new Error('SQLITE_FULL'));
    const { controller } = controllerPhone(new FakeRadio(RADIO_A), store);

    const saveFailure = controller.pair(FOUND_RADIO);
    // Its own reason, so Pair your radio does not say to check the PIN.
    await expect(saveFailure).rejects.toBeInstanceOf(RadioNotSavedError);
    await expect(saveFailure).rejects.toMatchObject({ cause: new Error('SQLITE_FULL') });
    expect(store.value).toBeNull();
    expect(controller.getSnapshot()).toMatchObject({ pairedRadio: null, link: 'disconnected' });
    expect(controller.client).toBeNull();

    // The hunter tries again (Pair your radio says it failed): this time it is remembered.
    await controller.pair(FOUND_RADIO);
    expect(store.value).toMatchObject({ peripheralId: FOUND_RADIO.id });
    expect(controller.getSnapshot().pairedRadio).toEqual(store.value);
    await controller.dispose();
  });

  it('forgotten while the save is still going: never shown as remembered', async () => {
    const store = memoryStore();
    let finishSave = () => undefined as void;
    jest
      .spyOn(store, 'save')
      .mockImplementationOnce(() => new Promise<void>((resolve) => (finishSave = resolve)));
    const { controller } = controllerPhone(new FakeRadio(RADIO_A), store);
    const pairing = controller.pair(FOUND_RADIO);
    await untilSnapshot(controller, (s) => s.link !== 'connecting');
    await controller.forget();
    finishSave();
    await pairing;
    expect(controller.getSnapshot().pairedRadio).toBeNull();
    await controller.dispose();
  });
});

describe('RadioController remembering a radio it paired', () => {
  it('a later reconnect whose save fails keeps the radio remembered as it was', async () => {
    const store = memoryStore();
    const { controller, radio } = await readyPhone(new FakeRadio(RADIO_A), store);
    const remembered = store.value;
    jest.spyOn(store, 'save').mockRejectedValueOnce(new Error('SQLITE_BUSY'));

    radio.dropLink();
    radio.restoreLink();
    await untilSnapshot(controller, (s) => s.link === 'ready');
    expect(store.save).toHaveBeenCalledTimes(1);
    expect(controller.getSnapshot().pairedRadio).toEqual(remembered);
    expect(store.value).toEqual(remembered);
    await controller.dispose();
  });
});
