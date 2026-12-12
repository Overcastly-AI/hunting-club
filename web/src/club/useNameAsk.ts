import { type Member } from '@huntclub/shared';
import { useState } from 'react';
import { needsYourName } from '../pages/YourName';
import { useReloadShell } from '../shell/shellClub';
import { useMyMembership, useSignedInUser } from '../signedInUser';

/** Who you are in the club, and whether to ask for your name (it is only the email's stand-in). */
export function useNameAsk(members: readonly Member[] | undefined) {
  const user = useSignedInUser();
  const me = useMyMembership(members);
  const [nameDone, setNameDone] = useState(false);
  const reloadShell = useReloadShell();
  const askName = !nameDone && needsYourName(me, user?.email);
  return { me, askName, setNameDone, reloadShell };
}
