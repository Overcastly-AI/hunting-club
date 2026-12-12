import { useEffect, useState } from 'react';
import type { ClubApi } from '../api/types';

/**
 * Whether the signed-in account is an operator (GET /operator/me), for the Operator area's place
 * in the sidebar and the More sheet. False until the club API says so, and whenever it cannot
 * (offline, an older API): the area stays hidden, never shown by mistake.
 */
export function useOperator(api: ClubApi): boolean {
  const [operator, setOperator] = useState(false);
  useEffect(() => {
    let live = true;
    api.isOperator().then(
      (yes) => live && setOperator(yes),
      () => live && setOperator(false),
    );
    return () => {
      live = false;
    };
  }, [api]);
  return operator;
}
