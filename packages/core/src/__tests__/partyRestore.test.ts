// Putting the saved party back at start (PartyService.restore): whatever the phone could not read
// or write is reported (never the join link's words), and `restored` always settles, so the safety
// keeper still puts our check-in and Ask for a Hand back and keeps saving them.
import { generatePartyChannelSet } from '@huntclub/mesh';
import { collect, seededRandom } from '@huntclub/mesh/testing';
import { PartyService } from '../partyService';
import { PartyRestoreError } from '../partyTypes';
import type { PartyStore } from '../partyStore';
import { FailingPartyStore, T0, party, savedParty, settle } from '../testing/party';

beforeEach(() => jest.useFakeTimers({ now: T0 }));
afterEach(() => jest.useRealTimers());

/** A service restarted over `store`, with what it reported. */
async function restarted(store: PartyStore) {
  const { phones } = await party({ size: 2 });
  const reported: unknown[] = [];
  const service = new PartyService(phones[0]!.ctx, {
    store,
    reportError: (error) => reported.push(error),
  });
  return { service, reported, changes: collect(service, 'change') };
}

/** A report names the step and the kind of failure, never the store's words (the key). */
function expectSafeReport(reported: unknown[], step: 'load' | 'save', words: string) {
  expect(reported).toEqual([expect.any(PartyRestoreError)]);
  const error = reported[0] as PartyRestoreError;
  expect(error.step).toBe(step);
  expect(error.message).toContain('SyntaxError');
  for (const text of [error.message, error.stack, JSON.stringify(error)]) {
    expect(text).not.toContain(words);
  }
}

describe('restore() when the phone cannot read or rewrite the saved party', () => {
  it('load fails: starts with no party, `restored` settles (rejected) and the failure is reported', async () => {
    const saved = savedParty(generatePartyChannelSet({ random: seededRandom(5) }));
    const store = new FailingPartyStore('load', saved);
    const { service, reported, changes } = await restarted(store);

    await expect(service.restore()).resolves.toBeNull();
    // Settled, so what waits on it goes on (the safety keeper, party chat); rejected, since
    // which party this phone is in is not known.
    await expect(service.restored).rejects.toBeInstanceOf(PartyRestoreError);
    expect(service.current).toBeNull();
    expect(changes).toEqual([null]);
    expectSafeReport(reported, 'load', saved.joinLink);

    // Nothing stops the hunter: a new party starts and is saved.
    const created = await settle(service.create());
    expect((await store.load())?.id).toBe(created.id);
  });

  it('a moved slot cannot be saved: the party comes back at its new slot, reported', async () => {
    const saved = savedParty(generatePartyChannelSet({ random: seededRandom(5) }), {
      channelIndex: 1,
    });
    const store = new FailingPartyStore('save', saved);
    const { service, reported } = await restarted(store);

    await expect(service.restore()).resolves.toMatchObject({ id: saved.id });
    await expect(service.restored).resolves.toMatchObject({ id: saved.id });
    expect(service.partyOf({ channel: 0 })).toBe(saved.id);
    expectSafeReport(reported, 'save', saved.joinLink);
  });
});

describe('restore() when the phone cannot read or rewrite the saved party', () => {
  it.each([
    ['no one to report to', {}],
    [
      'a reporter that throws',
      {
        reportError: () => {
          throw new Error('log full');
        },
      },
    ],
  ])('with %s, a failed load still settles', async (_name, extra) => {
    const { phones } = await party({ size: 2 });
    const store = new FailingPartyStore('load');
    const service = new PartyService(phones[0]!.ctx, { store, ...extra });
    await expect(service.restore()).resolves.toBeNull();
    await expect(service.restored).rejects.toBeInstanceOf(PartyRestoreError);
  });
});

describe('restore() when the saved party is read but damaged', () => {
  it('a saved party it cannot show (read, but damaged) still settles `restored`, reported', async () => {
    const saved = savedParty(generatePartyChannelSet({ random: seededRandom(5) }));
    // Read back without its members (a row written by hand, or half a write): not a party.
    const damaged = { ...saved, members: undefined } as unknown as typeof saved;
    const store: PartyStore = {
      load: () => Promise.resolve(damaged),
      save: () => Promise.resolve(),
      clear: () => Promise.resolve(),
    };
    const { service, reported } = await restarted(store);

    await expect(service.restore()).resolves.toBeNull();
    // The safety keeper waits on it: check-ins and Ask for a Hand are kept from here on.
    await expect(service.restored).rejects.toBeInstanceOf(PartyRestoreError);
    expect(service.current).toBeNull();
    expect(reported).toEqual([expect.objectContaining({ step: 'load' })]);
  });
});

it('PartyRestoreError: a native store rejecting with a bare string is named by its type only', () => {
  const error = new PartyRestoreError('load', 'decrypt failed for huntclub://join?cs=KEY');
  expect(error.message).toBe('The saved party could not be read (string)');
});
