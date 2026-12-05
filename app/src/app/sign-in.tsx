import { CLUB_TAB_ROUTE } from '../club/routes';
import { SignInScreen } from '../club/SignInScreen';
import { goBackOr } from '../navigation/goBack';

/**
 * Club sign-in, from the Club tab or a join screen. After joining from a link that opened the
 * app (nothing to go back to), it lands on the Club tab, which shows the club.
 */
export default function SignInRoute() {
  return <SignInScreen onDone={() => goBackOr(CLUB_TAB_ROUTE)} />;
}
