import { takeTurns } from '../turns';

describe('takeTurns', () => {
  it('starts each task once the one before has finished, failed or not', async () => {
    const inTurn = takeTurns();
    const log: string[] = [];
    let release: () => void = () => undefined;
    const first = inTurn(async () => {
      log.push('first starts');
      await new Promise<void>((resolve) => (release = resolve));
      log.push('first fails');
      throw new Error('first');
    });
    const second = inTurn(async () => {
      log.push('second starts');
      return 2;
    });
    await Promise.resolve();
    expect(log).toEqual(['first starts']);
    release();
    await expect(first).rejects.toThrow('first');
    await expect(second).resolves.toBe(2);
    expect(log).toEqual(['first starts', 'first fails', 'second starts']);
  });
});
