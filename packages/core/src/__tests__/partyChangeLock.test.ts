// PartyChangeLock (partyChangeLock.ts) on its own: one party change at a time.

import { PartyChangeLock } from '../partyChangeLock';
import { PartyError } from '../partyTypes';

describe('PartyChangeLock', () => {
  it('runs one change at a time, refusing another meanwhile, and frees up however it ends', async () => {
    const lock = new PartyChangeLock();
    let finish!: () => void;
    const first = lock.run(
      () => new Promise<string>((resolve) => (finish = () => resolve('done'))),
    );
    expect(lock.isBusy).toBe(true);
    await expect(lock.run(() => Promise.resolve('second'))).rejects.toEqual(
      new PartyError('busy', 'A party change is already in progress'),
    );
    finish();
    await expect(first).resolves.toBe('done');
    expect(lock.isBusy).toBe(false);

    await expect(lock.run(() => Promise.reject(new Error('radio said no')))).rejects.toThrow(
      'radio said no',
    );
    expect(lock.isBusy).toBe(false);
  });
});
