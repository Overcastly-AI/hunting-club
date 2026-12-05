import { AppState } from 'react-native';

/**
 * Whether the hunter is looking at the app. "Away" is anything but active: in the background, the
 * phone locked, or (iOS) the app switcher or a call covering it. While away, the in-app alerts
 * can't be seen, so the phone's own notifications take over.
 */
export type AwayState = {
  isAway(): boolean;
  /** Called with true when the app leaves the screen, false when it comes back. */
  onChange(listener: (away: boolean) => void): () => void;
};

export const appAway: AwayState = {
  isAway: () => AppState.currentState !== 'active',
  onChange(listener) {
    let last = appAway.isAway();
    const sub = AppState.addEventListener('change', (state) => {
      const away = state !== 'active';
      if (away === last) return;
      last = away;
      listener(away);
    });
    return () => sub.remove();
  },
};
