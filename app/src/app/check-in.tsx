import { router } from 'expo-router';

import { directChatHref } from '../chat/routes';
import { CheckInScreen } from '../checkin/CheckInScreen';
import { openAppUrl } from '../navigation/openAppUrl';
import { useNamePromptAtCheckIn } from '../profile/NamePrompt';

/** Back to the map: where Check In opens from (the sheet's Check In and Change mode). */
function backToMap() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/** Message Dale B. (an occupied zone, Zone only): the direct thread on the Chat tab. */
const messageHunter = (node: number) => openAppUrl(directChatHref(node, Date.now()));

/**
 * Check In, opened from the map's sheet (it is no longer a tab: docs/DESIGN.md "Map chrome").
 * The same screen and every mode as before, with a way back to the map.
 */
export default function CheckInRoute() {
  // The first check-in with no name set asks for one, after the check-in has gone out.
  const namePrompt = useNamePromptAtCheckIn();
  return (
    <>
      <CheckInScreen onCheckedIn={namePrompt.offer} onClose={backToMap} onMessage={messageHunter} />
      {namePrompt.sheet}
    </>
  );
}
