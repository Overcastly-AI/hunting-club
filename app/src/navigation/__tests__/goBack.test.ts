// Leaving a screen a link opened first (owner bug 2026-12-05: after joining from a Club QR code
// the phone camera opened, Sign in had nowhere to go back to and stayed put).
import { router } from 'expo-router';

import { CLUB_TAB_ROUTE } from '../../club/routes';
import { goBackOr } from '../goBack';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), replace: jest.fn(), canGoBack: jest.fn() },
}));

const mocked = router as jest.Mocked<typeof router>;

beforeEach(() => jest.clearAllMocks());

it('goes back to the screen this one was opened from', () => {
  mocked.canGoBack.mockReturnValue(true);
  goBackOr(CLUB_TAB_ROUTE);
  expect(mocked.back).toHaveBeenCalledTimes(1);
  expect(mocked.replace).not.toHaveBeenCalled();
});

it('opens the fallback when a link opened this screen first', () => {
  mocked.canGoBack.mockReturnValue(false);
  goBackOr(CLUB_TAB_ROUTE);
  expect(mocked.back).not.toHaveBeenCalled();
  expect(mocked.replace).toHaveBeenCalledWith(CLUB_TAB_ROUTE);
});
