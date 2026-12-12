// The shared latest-value ref (@huntclub/shared/useLatest), under real React.
import { useLatest } from '@huntclub/shared/useLatest';
import { renderHook } from '@testing-library/react';
import { useEffect } from 'react';

describe('useLatest', () => {
  it('holds the value of the first render', () => {
    const { result } = renderHook(() => useLatest('Big Oak'));
    expect(result.current.current).toBe('Big Oak');
  });

  it('keeps one ref across renders, holding the latest value', () => {
    const { result, rerender } = renderHook(({ name }) => useLatest(name), {
      initialProps: { name: 'Big Oak' },
    });
    const first = result.current;
    rerender({ name: 'Creek Stand' });
    expect(result.current).toBe(first);
    expect(first.current).toBe('Creek Stand');
  });

  it('is already the new value in the effects of the same render', () => {
    const seen: string[] = [];
    const { rerender } = renderHook(
      ({ name }) => {
        const latest = useLatest(name);
        useEffect(() => {
          seen.push(latest.current);
        });
      },
      { initialProps: { name: 'Big Oak' } },
    );
    rerender({ name: 'Creek Stand' });
    expect(seen).toEqual(['Big Oak', 'Creek Stand']);
  });

  it('lets a callback set up once call the latest callback', () => {
    const calls: string[] = [];
    const { result, rerender } = renderHook(({ onFire }) => useLatest(onFire), {
      initialProps: { onFire: () => calls.push('first') },
    });
    const fire = () => result.current.current();
    rerender({ onFire: () => calls.push('second') });
    fire();
    expect(calls).toEqual(['second']);
  });
});
