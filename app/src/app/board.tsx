import { BoardScreen } from '../board/BoardScreen';
import { CLUB_TAB_ROUTE } from '../club/routes';
import { goBackOr } from '../navigation/goBack';

/** Board mode, opened from the Club tab's Clubhouse board row; Leave board returns there. */
export default function BoardRoute() {
  return <BoardScreen onLeave={() => goBackOr(CLUB_TAB_ROUTE)} />;
}
