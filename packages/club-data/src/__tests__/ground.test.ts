// groundWriteFailure (ground.ts): how a failed property or zone transaction is reported.
import { TransactionFailed } from '../db';
import { GroundChanged, groundWriteFailure } from '../repository/ground';
import { expectCode } from '../testing/fixtures';

const failing = (e: unknown) => Promise.resolve().then(() => groundWriteFailure(e));

describe('groundWriteFailure', () => {
  it('reads a failed ground check (item 0) as the ground having changed', async () => {
    await expect(failing(new TransactionFailed(new Set([0, 1])))).rejects.toBeInstanceOf(
      GroundChanged,
    );
  });

  it('reads any other failed condition as the place being gone', async () => {
    await expectCode(failing(new TransactionFailed(new Set([1]))), 'not_found');
  });

  it('rethrows an error that is not a failed transaction', async () => {
    const error = new Error('throttled');
    await expect(failing(error)).rejects.toBe(error);
  });
});
