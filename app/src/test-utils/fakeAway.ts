import type { AwayState } from '../notifications/away';

/** The app in front or away (background, phone locked), switched by the test. */
export function fakeAway(away = false): AwayState & { set(away: boolean): void } {
  const listeners = new Set<(away: boolean) => void>();
  let current = away;
  return {
    isAway: () => current,
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set(next) {
      if (next === current) return;
      current = next;
      listeners.forEach((l) => l(next));
    },
  };
}
