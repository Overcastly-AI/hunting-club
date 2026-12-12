import { promised } from '../promised';

describe('promised', () => {
  it('runs the work at once and resolves with its value', async () => {
    const order: string[] = [];
    const answer = promised(() => {
      order.push('work');
      return 7;
    });
    order.push('after');
    expect(order).toEqual(['work', 'after']);
    await expect(answer).resolves.toBe(7);
  });

  it('turns a throw into a rejection, as an async function does', async () => {
    const boom = new Error('boom');
    const answer = promised(() => {
      throw boom;
    });
    await expect(answer).rejects.toBe(boom);
  });

  it('adopts a promise the work returns', async () => {
    await expect(promised(() => Promise.resolve('later'))).resolves.toBe('later');
  });
});
